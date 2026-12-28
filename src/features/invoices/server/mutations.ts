import {
  expireInvoiceCaches,
  nextDocument,
  dispatchPdf,
  removeInvoicePdf,
} from "./effects";
import { withRLS } from "@/db/createDrizzleClient";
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
  if (
    !ctx ||
    ctx.orgId !== orgId ||
    (ctx.role !== "owner" && ctx.role !== "admin")
  )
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
    dueDate?: string | null;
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

      // 5. Insert invoice
      const [newInvoice] = await tx
        .insert(invoices)
        .values({
          orgId,
          clientId: input.clientId,
          projectId: input.projectId || null,
          number: claimedNumber,
          status: "draft",
          dueDate: input.dueDate ?? null,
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

    expireInvoiceCaches(orgId, created.id);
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
    const result = await withLockedInvoice(
      orgId,
      invoiceId,
      async (tx, existing) => {
        // An acknowledged send may be retried after the response was lost.
        if (existing.status === "sent" && newStatus === "sent") {
          return { row: existing, previous: null, dispatch: false };
        }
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
          ...(newStatus === "sent" ? nextDocument(existing.pdfRevision) : {}),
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
          .returning();

        if (!updated) {
          throw new Error("Invoice not found or update failed.");
        }
        return {
          row: updated,
          previous:
            newStatus === "sent"
              ? (existing.pdfStorageKey ?? existing.pdfUrl)
              : null,
          dispatch: newStatus === "sent",
        };
      },
    );
    expireInvoiceCaches(orgId, invoiceId);
    if (result.dispatch) await dispatchPdf(result.row);
    await removeInvoicePdf(orgId, invoiceId, result.previous);
    const row = result.row;
    return {
      id: row.id,
      orgId: row.orgId,
      clientId: row.clientId,
      projectId: row.projectId,
      number: row.number,
      status: row.status,
      dueDate: row.dueDate,
      currency: row.currency,
      amountCents: row.amountCents,
      taxRateBasisPoints: row.taxRateBasisPoints,
      notes: row.notes,
      pdfUrl: row.pdfUrl,
      pdfStatus: row.pdfStatus,
      pdfGeneratedAt: row.pdfGeneratedAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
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

    const result = await withRLS(ctx, async (tx) => {
      // Lock in a consistent order so overlapping bulk deletes cannot deadlock.
      const locked = await tx
        .select({
          id: invoices.id,
          status: invoices.status,
          stripePaymentIntentId: invoices.stripePaymentIntentId,
          key: invoices.pdfStorageKey,
          url: invoices.pdfUrl,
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
      return { deleted, locked };
    });
    expireInvoiceCaches(orgId, ...ids);
    for (const row of result.locked)
      await removeInvoicePdf(orgId, row.id, row.key ?? row.url);
    return result.deleted;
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
 * Updates an existing invoice, deleting and rewriting its line items in a transaction.
 */
export async function updateInvoiceInDb(
  orgId: string,
  invoiceId: string,
  input: {
    clientId: string;
    projectId?: string | null;
    dueDate?: string | null;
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
    const result = await withLockedInvoice(
      orgId,
      invoiceId,
      async (tx, existing) => {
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

        // 3. Update invoice header
        const [updatedInvoice] = await tx
          .update(invoices)
          .set({
            ...nextDocument(existing.pdfRevision),
            ...(retirePayment ? { stripePaymentIntentId: null } : {}),
            clientId: input.clientId,
            projectId: input.projectId ?? null,
            dueDate: input.dueDate ?? null,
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

        return {
          row: updatedInvoice,
          previous: existing.pdfStorageKey ?? existing.pdfUrl,
          revision: existing.pdfRevision + 1,
        };
      },
    );
    expireInvoiceCaches(orgId, invoiceId);
    if (result.row.status !== "draft")
      await dispatchPdf({ id: invoiceId, orgId, pdfRevision: result.revision });
    await removeInvoicePdf(orgId, invoiceId, result.previous);
    return result.row;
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
