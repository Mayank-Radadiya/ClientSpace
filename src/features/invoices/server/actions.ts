"use server";

import { revalidateTag } from "next/cache";
import { and, count, eq, gte } from "drizzle-orm";
import { invoices, organizations, clients, projects } from "@/db/schema";
import { withRLS } from "@/db/createDrizzleClient";
import { getSessionContext } from "@/lib/auth/session";
import { InvoicePaymentConflict } from "@/lib/stripe/payment-intents";
import { inngest } from "@/inngest/client";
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
      dueDate: data.dueDate ? new Date(data.dueDate) : undefined,
      currency: data.currency,
      taxRateBasisPoints: data.taxRateBasisPoints,
      notes: data.notes,
      items: data.items,
    });

    // Invalidate list queries
    revalidateTag(`org-${ctx.orgId}-invoices`, "max");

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

  const existingInvoiceStatus = checkResult.status;

  try {
    const updated = await updateInvoiceInDb(ctx.orgId, data.id, {
      clientId: data.clientId,
      projectId: data.projectId,
      dueDate: data.dueDate ? new Date(data.dueDate) : undefined,
      currency: data.currency,
      taxRateBasisPoints: data.taxRateBasisPoints,
      notes: data.notes,
      items: data.items,
    });

    // If already sent or paid, trigger PDF regeneration
    if (
      existingInvoiceStatus === "sent" ||
      existingInvoiceStatus === "paid" ||
      existingInvoiceStatus === "overdue"
    ) {
      await inngest.send({
        name: "invoices/generate.pdf.requested",
        data: { invoiceId: data.id, orgId: ctx.orgId },
      });
    }

    // Invalidate list & detail cache
    revalidateTag(`org-${ctx.orgId}-invoices`, "max");
    revalidateTag(`org-${ctx.orgId}-invoice-${data.id}`, "max");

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

  // Validate state machine
  const validation = await withRLS(ctx, async (tx) => {
    const invoice = await tx.query.invoices.findFirst({
      where: and(eq(invoices.id, invoiceId), eq(invoices.orgId, ctx.orgId)),
      columns: { id: true, status: true, pdfUrl: true, number: true },
    });
    if (!invoice) return { error: "Invoice not found." };
    if (!canTransition(invoice.status as InvoiceStatus, newStatus)) {
      return {
        error: `Cannot transition invoice from "${invoice.status}" to "${newStatus}".`,
      };
    }
    return { invoice };
  });

  if (validation.error || !validation.invoice) {
    return { error: validation.error };
  }

  try {
    await updateInvoiceStatusInDb(ctx.orgId, invoiceId, newStatus);

    // Trigger async PDF generation when invoice is sent — Inngest handles this
    // in the background without blocking the request thread.
    if (newStatus === "sent") {
      await inngest.send({
        name: "invoices/generate.pdf.requested",
        data: { invoiceId, orgId: ctx.orgId },
      });
    }

    // Revalidate list & detail cache
    revalidateTag(`org-${ctx.orgId}-invoices`, "max");
    revalidateTag(`org-${ctx.orgId}-invoice-${invoiceId}`, "max");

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

export async function bulkUpdateInvoiceStatus(input: {
  invoiceIds: string[];
  status: "sent" | "paid";
}): Promise<ActionState> {
  const { invoiceIds, status } = input;
  if (!invoiceIds.length) return { success: true };

  let allSuccess = true;
  for (const id of invoiceIds) {
    const res = await updateInvoiceStatus({ invoiceId: id, status });
    if (!res.success) {
      allSuccess = false;
      console.error("[bulkUpdateInvoiceStatus] Invoice update failed");
    }
  }

  if (!allSuccess) {
    return { error: "Some invoices could not be updated." };
  }
  return { success: true };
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

  try {
    await deleteInvoicesInDb(ctx.orgId, parsed.data.invoiceIds);

    // Revalidate lists & detail caches
    revalidateTag(`org-${ctx.orgId}-invoices`, "max");
    for (const id of parsed.data.invoiceIds) {
      revalidateTag(`org-${ctx.orgId}-invoice-${id}`, "max");
    }

    return { success: true };
  } catch (error) {
    console.error("[deleteInvoices] Action failed");
    return { error: publicInvoiceError(error, "Failed to delete invoices.") };
  }
}
