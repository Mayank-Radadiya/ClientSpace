"use server";

import { and, count, eq, gte, inArray } from "drizzle-orm";
import { invoices, organizations, clients, projects } from "@/db/schema";
import { withRLS } from "@/db/createDrizzleClient";
import { getSessionContext } from "@/lib/auth/session";
import { InvoicePaymentConflict } from "@/lib/stripe/payment-intents";
import {
  checkSharedRateLimit,
  RATE_LIMIT_UNAVAILABLE,
} from "@/lib/rate-limit-availability";
import { z } from "zod";
import {
  canTransition,
  createInvoiceSchema,
  type CreateInvoiceInput,
  deleteInvoicesSchema,
  editInvoiceSchema,
  type EditInvoiceInput,
  INVOICE_STATUSES,
  type InvoiceStatus,
  updateInvoiceStatusSchema,
  type UpdateInvoiceStatusInput,
} from "../schemas";
import {
  createInvoiceInDb,
  updateInvoiceInDb,
  updateInvoiceStatusInDb,
  deleteInvoicesInDb,
  InvoiceMutationConflict,
} from "./mutations";

async function mutationError(userId: string) {
  try {
    const { getMutationRateLimiter } = await import("@/lib/redis");
    if (!(await checkSharedRateLimit(getMutationRateLimiter, userId)))
      return "Too many attempts. Try again shortly.";
  } catch {
    return RATE_LIMIT_UNAVAILABLE;
  }
}

export type ActionState<T = undefined> = {
  success?: boolean;
  error?: string;
  fieldErrors?: Record<string, string[]>;
  data?: T;
};

export type CreateInvoiceResult = {
  invoiceId: string;
  invoiceNumber: number;
  formattedNumber: string;
  totalCents: number;
};

// Conflict classes can carry arbitrary text. Only known user-facing messages may leave the server.
const publicMutationConflicts = new Set([
  "Client not found in this organization.",
  "Project not found in this organization.",
  "Invoices not found or unauthorized.",
  "Paid invoices cannot be deleted.",
  "Paid invoices cannot be edited. Create a new invoice or draft adjustment instead.",
  "Issued invoices linked to billed time cannot be deleted.",
]);

const publicPaymentConflicts = new Set([
  "This invoice has a payment in progress or already completed.",
  "The invoice payment could not be canceled.",
  "Could not verify or cancel the invoice payment. Please try again.",
]);

function publicInvoiceError(
  error: unknown,
  fallback: string,
  targetStatus?: InvoiceStatus,
): string {
  if (
    error instanceof InvoicePaymentConflict &&
    publicPaymentConflicts.has(error.message)
  ) {
    return error.message;
  }
  if (error instanceof InvoiceMutationConflict) {
    if (publicMutationConflicts.has(error.message)) return error.message;
    if (
      targetStatus &&
      INVOICE_STATUSES.some(
        (status) =>
          error.message ===
          `Cannot transition invoice from "${status}" to "${targetStatus}".`,
      )
    ) {
      return error.message;
    }
  }
  return fallback;
}

/**
 * Server Action to atomically create a new invoice and trigger tag invalidation.
 */
export async function createInvoice(
  input: CreateInvoiceInput,
): Promise<ActionState<CreateInvoiceResult>> {
  const ctx = await getSessionContext();
  if (!ctx) return { error: "You must be logged in." };
  if (ctx.role !== "owner" && ctx.role !== "admin") {
    return { error: "Only Admins and Owners can create invoices." };
  }

  const parsed = createInvoiceSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: "Validation failed",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<
        string,
        string[]
      >,
    };
  }
  const limit = await mutationError(ctx.userId);
  if (limit) return { error: limit };
  const data = parsed.data;

  // Plan limit check & FK check
  const checkResult = await withRLS(ctx, async (tx) => {
    const org = await tx.query.organizations.findFirst({
      where: eq(organizations.id, ctx.orgId),
      columns: { plan: true },
    });

    if (org?.plan === "starter") {
      const startOfMonth = new Date();
      startOfMonth.setDate(1);
      startOfMonth.setHours(0, 0, 0, 0);

      const [countResult] = await tx
        .select({ value: count() })
        .from(invoices)
        .where(
          and(
            eq(invoices.orgId, ctx.orgId),
            gte(invoices.createdAt, startOfMonth),
          ),
        );

      if ((countResult?.value ?? 0) >= 5) {
        return {
          error:
            "You have reached the 5 invoice/month limit on the Starter plan. Upgrade to Pro to create more invoices.",
        };
      }
    }

    const client = await tx.query.clients.findFirst({
      where: and(eq(clients.id, data.clientId), eq(clients.orgId, ctx.orgId)),
      columns: { id: true },
    });
    if (!client) return { error: "Client not found in your organization." };

    if (data.projectId) {
      const project = await tx.query.projects.findFirst({
        where: and(
          eq(projects.id, data.projectId),
          eq(projects.orgId, ctx.orgId),
        ),
        columns: { id: true },
      });
      if (!project) return { error: "Project not found in your organization." };
    }

    return null;
  });

  if (checkResult && checkResult.error) {
    return { error: checkResult.error };
  }

  try {
    const newInvoice = await createInvoiceInDb(ctx.orgId, {
      clientId: data.clientId,
      projectId: data.projectId,
      dueDate: data.dueDate,
      currency: data.currency,
      taxRateBasisPoints: data.taxRateBasisPoints,
      notes: data.notes,
      items: data.items,
    });

    return {
      success: true,
      data: {
        invoiceId: newInvoice.id,
        invoiceNumber: newInvoice.number,
        formattedNumber: `INV-${newInvoice.number}`,
        totalCents: newInvoice.amountCents,
      },
    };
  } catch (error) {
    console.error("[createInvoice] Action failed");
    if (
      error instanceof Error &&
      error.message === "Only owners and admins can create invoices."
    ) {
      return { error: "Only owners and admins can create invoices." };
    }
    return {
      error: publicInvoiceError(
        error,
        "Failed to save invoice. Please try again.",
      ),
    };
  }
}

/**
 * Server Action to edit an existing invoice.
 */
export async function updateInvoice(
  input: EditInvoiceInput,
): Promise<ActionState<CreateInvoiceResult>> {
  const ctx = await getSessionContext();
  if (!ctx) return { error: "You must be logged in." };
  if (ctx.role !== "owner" && ctx.role !== "admin") {
    return { error: "Only Admins and Owners can edit invoices." };
  }

  const parsed = editInvoiceSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: "Validation failed",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<
        string,
        string[]
      >,
    };
  }
  const limit = await mutationError(ctx.userId);
  if (limit) return { error: limit };
  const data = parsed.data;

  // Verify invoice existence and client/project ownership
  const checkResult = await withRLS(ctx, async (tx) => {
    const existing = await tx.query.invoices.findFirst({
      where: and(eq(invoices.id, data.id), eq(invoices.orgId, ctx.orgId)),
      columns: { id: true, status: true },
    });
    if (!existing) return { error: "Invoice not found or unauthorized." };

    const client = await tx.query.clients.findFirst({
      where: and(eq(clients.id, data.clientId), eq(clients.orgId, ctx.orgId)),
      columns: { id: true },
    });
    if (!client) return { error: "Client not found in your organization." };

    if (data.projectId) {
      const project = await tx.query.projects.findFirst({
        where: and(
          eq(projects.id, data.projectId),
          eq(projects.orgId, ctx.orgId),
        ),
        columns: { id: true },
      });
      if (!project) return { error: "Project not found in your organization." };
    }

    return { status: existing.status };
  });

  if ("error" in checkResult) {
    return { error: checkResult.error };
  }

  try {
    const updated = await updateInvoiceInDb(ctx.orgId, data.id, {
      clientId: data.clientId,
      projectId: data.projectId,
      dueDate: data.dueDate,
      currency: data.currency,
      taxRateBasisPoints: data.taxRateBasisPoints,
      notes: data.notes,
      items: data.items,
    });

    return {
      success: true,
      data: {
        invoiceId: updated.id,
        invoiceNumber: updated.number,
        formattedNumber: `INV-${updated.number}`,
        totalCents: updated.amountCents,
      },
    };
  } catch (error) {
    console.error("[updateInvoice] Action failed");
    return {
      error: publicInvoiceError(
        error,
        "Failed to update invoice. Please try again.",
      ),
    };
  }
}

/**
 * Server Action to transition invoice status, caching PDFs, and invalidating tags.
 */
export async function updateInvoiceStatus(
  input: UpdateInvoiceStatusInput,
): Promise<ActionState> {
  const ctx = await getSessionContext();
  if (!ctx) return { error: "You must be logged in." };
  if (ctx.role !== "owner" && ctx.role !== "admin") {
    return { error: "Only Admins and Owners can update invoice status." };
  }

  const parsed = updateInvoiceStatusSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Invalid input." };
  }
  const { invoiceId, status: newStatus } = parsed.data;

  const limit = await mutationError(ctx.userId);
  if (limit) return { error: limit };
  const invoice = await withRLS(ctx, (tx) =>
    tx.query.invoices.findFirst({
      where: and(eq(invoices.id, invoiceId), eq(invoices.orgId, ctx.orgId)),
      columns: { id: true },
    }),
  );
  if (!invoice) return { error: "Invoice not found." };
  try {
    await updateInvoiceStatusInDb(ctx.orgId, invoiceId, newStatus);

    return { success: true };
  } catch (error) {
    console.error("[updateInvoiceStatus] Mutation failed");
    return {
      error: publicInvoiceError(
        error,
        "Failed to update invoice status.",
        newStatus,
      ),
    };
  }
}

const bulkStatusSchema = z.strictObject({
  ...deleteInvoicesSchema.shape,
  status: updateInvoiceStatusSchema.shape.status,
});
type BulkFailure = { id: string; number: number | null; reason: string };

/** Validate once and report each independent transaction, including partial success. */
export async function bulkUpdateInvoiceStatus(
  input: z.infer<typeof bulkStatusSchema>,
) {
  const updatedIds: string[] = [];
  const failed: BulkFailure[] = [];
  const parsed = bulkStatusSchema.safeParse(input);
  const ctx = await getSessionContext();
  if (!parsed.success || !ctx || (ctx.role !== "admin" && ctx.role !== "owner"))
    return {
      updatedIds,
      failed,
      error: "Invalid or unauthorized invoice selection.",
    };
  const limit = await mutationError(ctx.userId);
  if (limit) return { updatedIds, failed, error: limit };
  const { invoiceIds, status } = parsed.data;
  const ids = [...new Set(invoiceIds)];
  const rows = await withRLS(ctx, (tx) =>
    tx
      .select({
        id: invoices.id,
        number: invoices.number,
        status: invoices.status,
      })
      .from(invoices)
      .where(and(eq(invoices.orgId, ctx.orgId), inArray(invoices.id, ids))),
  );
  const byId = new Map(rows.map((row) => [row.id, row]));
  for (const id of ids) {
    const row = byId.get(id);
    if (!row) {
      failed.push({ id, number: null, reason: "Invoice not found." });
      continue;
    }
    if (!canTransition(row.status, status)) {
      failed.push({
        id,
        number: row.number,
        reason: "Cannot mark a " + row.status + " invoice as " + status + ".",
      });
      continue;
    }
    try {
      await updateInvoiceStatusInDb(ctx.orgId, id, status);
      updatedIds.push(id);
    } catch (error) {
      failed.push({
        id,
        number: row.number,
        reason: publicInvoiceError(error, "Could not update invoice.", status),
      });
    }
  }
  return { updatedIds, failed, error: undefined };
}

/**
 * Server Action to delete invoices bulk/single.
 */
export async function deleteInvoices(
  invoiceIds: string[],
): Promise<ActionState> {
  if (Array.isArray(invoiceIds) && invoiceIds.length === 0)
    return { success: true };
  const parsed = deleteInvoicesSchema.safeParse({ invoiceIds });
  if (!parsed.success)
    return { error: parsed.error.issues[0]?.message ?? "Invalid invoice IDs." };

  const ctx = await getSessionContext();
  if (!ctx) return { error: "You must be logged in." };
  if (ctx.role !== "owner" && ctx.role !== "admin") {
    return { error: "Only Admins and Owners can delete invoices." };
  }

  const limit = await mutationError(ctx.userId);
  if (limit) return { error: limit };
  try {
    await deleteInvoicesInDb(ctx.orgId, parsed.data.invoiceIds);

    return { success: true };
  } catch (error) {
    console.error("[deleteInvoices] Action failed");
    return { error: publicInvoiceError(error, "Failed to delete invoices.") };
  }
}
