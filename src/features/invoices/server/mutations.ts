import { revalidateTag } from "next/cache";
import { createDrizzleClient, withRLS } from "@/db/createDrizzleClient";
import { sql, and, asc, eq, inArray } from "drizzle-orm";
import {
  activityLogs,
  invoices,
  invoiceLineItems,
  timeEntries,
} from "@/db/schema";
import {
  findOrgClient,
  findOrgProject,
  getActiveOrgRole,
} from "@/db/tenantReferences";
import { resolveRequestContext } from "@/db/requestContext";
import type { TransactionScope } from "@/db/rls";
import {
  cancelInvoicePaymentIntents,
  InvoicePaymentConflict,
} from "@/lib/stripe/payment-intents";

import { calculateTotals, canTransition, type InvoiceStatus } from "../schemas";
import { claimInvoiceNumber, lockInvoiceNumbering } from "./invoiceNumber";

export class InvoiceMutationConflict extends Error {}

async function withLockedInvoice<T>(
  orgId: string,
  invoiceId: string,
  operation: (
    tx: TransactionScope,
    invoice: typeof invoices.$inferSelect,
  ) => Promise<T>,
) {
  const ctx = await resolveRequestContext();
  if (!ctx || ctx.orgId !== orgId)
    throw new Error("Invoice not found or unauthorized.");

  return withRLS(ctx, async (tx) => {
    // Portal intent creation holds the same row lock. Read the current intent
    // and finish canceling it before any invoice change can become visible.
    const [invoice] = await tx
      .select()
      .from(invoices)
      .where(and(eq(invoices.id, invoiceId), eq(invoices.orgId, orgId)))
      .for("update");
    if (!invoice) throw new Error("Invoice not found or unauthorized.");
    return operation(tx, invoice);
  });
}

/**
 * Creates a new invoice, assigning a sequential invoice number atomically
 * protected by a transaction-local Postgres advisory lock on the organization.
 */
export async function createInvoiceInDb(
  orgId: string,
  input: {
    clientId: string;
    projectId?: string | null;
    dueDate?: Date | null;
    currency: "USD" | "EUR" | "GBP" | "CAD" | "AUD";
    taxRateBasisPoints?: number;
    notes?: string | null;
    items: Array<{
      description: string;
      quantity: number;
      unitPriceCents: number;
    }>;
  },
) {
  const ctx = await resolveRequestContext();
  if (
    !ctx ||
    ctx.orgId !== orgId ||
    (ctx.role !== "owner" && ctx.role !== "admin")
  ) {
    throw new Error("Only owners and admins can create invoices.");
  }

  try {
    const created = await withRLS(ctx, async (tx) => {
      await lockInvoiceNumbering(tx, orgId);
      // Membership can change while the transaction is waiting for its number.
      const role = await getActiveOrgRole(tx, ctx);
      if (role !== "owner" && role !== "admin")
        throw new Error("Only owners and admins can create invoices.");
      if (!(await findOrgClient(tx, orgId, input.clientId))) {
        throw new InvoiceMutationConflict(
          "Client not found in this organization.",
        );
      }
      if (
        input.projectId &&
        !(await findOrgProject(tx, orgId, input.projectId))
      ) {
        throw new InvoiceMutationConflict(
          "Project not found in this organization.",
        );
      }

      const claimedNumber = await claimInvoiceNumber(tx, orgId);

      // 4. Calculate total cents basis
      const { total: grandTotalCents } = calculateTotals(
        input.items,
        input.taxRateBasisPoints ?? 0,
      );

      const toDateString = (date: Date): string => {
        return date.toISOString().split("T")[0]!;
      };

      // 5. Insert invoice
      const [newInvoice] = await tx
        .insert(invoices)
        .values({
          orgId,
          clientId: input.clientId,
          projectId: input.projectId || null,
          number: claimedNumber,
          status: "draft",
          dueDate: input.dueDate ? toDateString(input.dueDate) : null,
          currency: input.currency,
          amountCents: grandTotalCents,
          taxRateBasisPoints: input.taxRateBasisPoints ?? 0,
          notes: input.notes ?? null,
        })
        .returning({
          id: invoices.id,
          orgId: invoices.orgId,
          clientId: invoices.clientId,
          projectId: invoices.projectId,
          number: invoices.number,
          status: invoices.status,
          dueDate: invoices.dueDate,
          currency: invoices.currency,
          amountCents: invoices.amountCents,
          taxRateBasisPoints: invoices.taxRateBasisPoints,
          notes: invoices.notes,
          pdfUrl: invoices.pdfUrl,
          createdAt: invoices.createdAt,
          updatedAt: invoices.updatedAt,
        });

      if (!newInvoice) throw new Error("Failed to insert invoice.");

      // 6. Insert line items
      await tx.insert(invoiceLineItems).values(
        input.items.map((item) => ({
          invoiceId: newInvoice.id,
          description: item.description,
          quantity: item.quantity.toString(),
          unitPriceCents: item.unitPriceCents,
        })),
      );

      await tx.insert(activityLogs).values({
        orgId,
        projectId: newInvoice.projectId,
        actorId: ctx.userId,
        eventType: "invoice_created",
        // This event predates the schema's TypeScript metadata union.
        metadata: sql`${JSON.stringify({
          event: "invoice.created",
          invoiceNumber: claimedNumber,
        })}::jsonb`,
      });

      return newInvoice;
    });

    try {
      revalidateTag(`org-${orgId}-activity`, "max");
    } catch {
      console.error(
        "Could not invalidate the activity cache after invoice creation",
      );
    }
    return created;
  } catch (error) {
    console.error("[createInvoiceInDb] Invoice creation failed");
    throw error;
  }
}

/**
 * Updates an invoice's status and logs paidAt timestamp if status -> paid.
 */
export async function updateInvoiceStatusInDb(
  orgId: string,
  invoiceId: string,
  newStatus: InvoiceStatus,
) {
  try {
    return await withLockedInvoice(orgId, invoiceId, async (tx, existing) => {
      if (!canTransition(existing.status, newStatus)) {
        throw new InvoiceMutationConflict(
          `Cannot transition invoice from "${existing.status}" to "${newStatus}".`,
        );
      }

      const intentId = existing.stripePaymentIntentId;
      const retirePayment = intentId && newStatus === "paid";
      if (retirePayment) await cancelInvoicePaymentIntents([intentId]);

      const updateValues: Partial<typeof invoices.$inferInsert> = {
        ...(retirePayment ? { stripePaymentIntentId: null } : {}),
        status: newStatus,
        updatedAt: new Date(),
      };
      if (newStatus === "paid") {
        updateValues.paidAt = new Date();
      }

      const [updated] = await tx
        .update(invoices)
        .set(updateValues)
        .where(and(eq(invoices.id, invoiceId), eq(invoices.orgId, orgId)))
        .returning({
          id: invoices.id,
          orgId: invoices.orgId,
          clientId: invoices.clientId,
          projectId: invoices.projectId,
          number: invoices.number,
          status: invoices.status,
          dueDate: invoices.dueDate,
          currency: invoices.currency,
          amountCents: invoices.amountCents,
          taxRateBasisPoints: invoices.taxRateBasisPoints,
          notes: invoices.notes,
          pdfUrl: invoices.pdfUrl,
          pdfStatus: invoices.pdfStatus,
          pdfGeneratedAt: invoices.pdfGeneratedAt,
          createdAt: invoices.createdAt,
          updatedAt: invoices.updatedAt,
        });

      if (!updated) {
        throw new Error("Invoice not found or update failed.");
      }
      return updated;
    });
  } catch (error) {
    if (
      error instanceof InvoiceMutationConflict ||
      error instanceof InvoicePaymentConflict
    )
      throw error;
    console.error("[updateInvoiceStatusInDb] Invoice status update failed");
    throw new Error("Failed to update invoice status.");
  }
}

/** Delete unpaid invoices and their line items after retiring outstanding Stripe intents. */
export async function deleteInvoicesInDb(orgId: string, invoiceIds: string[]) {
  if (!invoiceIds.length) return [];

  const ids = [...new Set(invoiceIds)];
  const invoiceScope = and(
    inArray(invoices.id, ids),
    eq(invoices.orgId, orgId),
  );
  try {
    const ctx = await resolveRequestContext();
    if (
      !ctx ||
      ctx.orgId !== orgId ||
      (ctx.role !== "owner" && ctx.role !== "admin")
    ) {
      throw new InvoiceMutationConflict("Invoices not found or unauthorized.");
    }

    return await withRLS(ctx, async (tx) => {
      // Lock in a consistent order so overlapping bulk deletes cannot deadlock.
      const locked = await tx
        .select({
          id: invoices.id,
          status: invoices.status,
          stripePaymentIntentId: invoices.stripePaymentIntentId,
        })
        .from(invoices)
        .where(invoiceScope)
        .orderBy(asc(invoices.id))
        .for("update");

      if (locked.length !== ids.length) {
        throw new InvoiceMutationConflict(
          "Invoices not found or unauthorized.",
        );
      }
      if (locked.some((invoice) => invoice.status === "paid")) {
        throw new InvoiceMutationConflict("Paid invoices cannot be deleted.");
      }

      const draftIds = locked
        .filter(({ status }) => status === "draft")
        .map(({ id }) => id);
      const issuedIds = locked
        .filter(({ status }) => status !== "draft")
        .map(({ id }) => id);
      if (issuedIds.length > 0) {
        const linkedTime = await tx.query.timeEntries.findFirst({
          where: and(
            eq(timeEntries.orgId, orgId),
            inArray(timeEntries.billedInvoiceId, issuedIds),
          ),
          columns: { id: true },
        });
        if (linkedTime) {
          throw new InvoiceMutationConflict(
            "Issued invoices linked to billed time cannot be deleted.",
          );
        }
      }

      await cancelInvoicePaymentIntents(
        locked
          .map((invoice) => invoice.stripePaymentIntentId)
          .filter((id) => id !== null),
      );

      // Discarding a draft releases its time in the same transaction.
      if (draftIds.length > 0) {
        await tx
          .update(timeEntries)
          .set({ billedInvoiceId: null, updatedAt: new Date() })
          .where(
            and(
              eq(timeEntries.orgId, orgId),
              inArray(timeEntries.billedInvoiceId, draftIds),
            ),
          );
      }

      // The invoice foreign key cascades line item deletion in the same transaction.
      const deleted = await tx
        .delete(invoices)
        .where(invoiceScope)
        .returning({ id: invoices.id });
      if (deleted.length !== locked.length)
        throw new Error("Invoice delete did not affect every locked row.");
      return deleted;
    });
  } catch (error) {
    if (
      error instanceof InvoiceMutationConflict ||
      error instanceof InvoicePaymentConflict
    )
      throw error;
    console.error("[deleteInvoicesInDb] Invoice delete failed");
    throw new Error("Failed to delete invoices.");
  }
}

/**
 * Updates PDF generation state fields on an invoice.
 * Called by the Inngest generateInvoicePdf worker steps.
 * orgId is required to scope the update to the correct tenant.
 */
export async function updateInvoicePdfStatus(
  orgId: string,
  invoiceId: string,
  update: {
    pdfStatus: "pending" | "generating" | "ready" | "failed";
    pdfUrl?: string | null;
    pdfGeneratedAt?: Date | null;
  },
) {
  try {
    const db = await createDrizzleClient();
    await db
      .update(invoices)
      .set({
        pdfStatus: update.pdfStatus,
        ...(update.pdfUrl !== undefined ? { pdfUrl: update.pdfUrl } : {}),
        ...(update.pdfGeneratedAt !== undefined
          ? { pdfGeneratedAt: update.pdfGeneratedAt }
          : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(invoices.id, invoiceId), eq(invoices.orgId, orgId)));
  } catch (error) {
    console.error("[updateInvoicePdfStatus] Database update failed:", error);
    throw error;
  }
}

/**
 * Updates an existing invoice, deleting and rewriting its line items in a transaction.
 */
export async function updateInvoiceInDb(
  orgId: string,
  invoiceId: string,
  input: {
    clientId: string;
    projectId?: string | null;
    dueDate?: Date | null;
    currency: "USD" | "EUR" | "GBP" | "CAD" | "AUD";
    taxRateBasisPoints?: number;
    notes?: string | null;
    items: Array<{
      description: string;
      quantity: number;
      unitPriceCents: number;
    }>;
  },
) {
  try {
    return await withLockedInvoice(orgId, invoiceId, async (tx, existing) => {
      // 2. Calculate totals
      if (existing.status === "paid") {
        throw new InvoiceMutationConflict(
          "Paid invoices cannot be edited. Create a new invoice or draft adjustment instead.",
        );
      }
      const { total: grandTotalCents } = calculateTotals(
        input.items,
        input.taxRateBasisPoints ?? 0,
      );

      const intentId = existing.stripePaymentIntentId;
      const retirePayment =
        intentId &&
        (existing.amountCents !== grandTotalCents ||
          existing.currency !== input.currency ||
          existing.clientId !== input.clientId);
      if (retirePayment) await cancelInvoicePaymentIntents([intentId]);

      const toDateString = (date: Date): string => {
        return date.toISOString().split("T")[0]!;
      };

      // 3. Update invoice header
      const [updatedInvoice] = await tx
        .update(invoices)
        .set({
          ...(retirePayment ? { stripePaymentIntentId: null } : {}),
          clientId: input.clientId,
          projectId: input.projectId ?? null,
          dueDate: input.dueDate ? toDateString(input.dueDate) : null,
          currency: input.currency,
          amountCents: grandTotalCents,
          taxRateBasisPoints: input.taxRateBasisPoints ?? 0,
          notes: input.notes ?? null,
          updatedAt: new Date(),
        })
        .where(and(eq(invoices.id, invoiceId), eq(invoices.orgId, orgId)))
        .returning({
          id: invoices.id,
          orgId: invoices.orgId,
          clientId: invoices.clientId,
          projectId: invoices.projectId,
          number: invoices.number,
          status: invoices.status,
          dueDate: invoices.dueDate,
          currency: invoices.currency,
          amountCents: invoices.amountCents,
          taxRateBasisPoints: invoices.taxRateBasisPoints,
          notes: invoices.notes,
          pdfUrl: invoices.pdfUrl,
          createdAt: invoices.createdAt,
          updatedAt: invoices.updatedAt,
        });

      if (!updatedInvoice) throw new Error("Failed to update invoice.");

      // 4. Delete old line items
      await tx
        .delete(invoiceLineItems)
        .where(eq(invoiceLineItems.invoiceId, invoiceId));

      // 5. Insert new line items
      await tx.insert(invoiceLineItems).values(
        input.items.map((item) => ({
          invoiceId: invoiceId,
          description: item.description,
          quantity: item.quantity.toString(),
          unitPriceCents: item.unitPriceCents,
        })),
      );

      return updatedInvoice;
    });
  } catch (error) {
    if (
      error instanceof InvoicePaymentConflict ||
      error instanceof InvoiceMutationConflict
    )
      throw error;
    console.error("[updateInvoiceInDb] Invoice update failed");
    throw new Error("Failed to update invoice.");
  }
}
