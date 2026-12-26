import { and, eq, ne, sql } from "drizzle-orm";
import { revalidateTag } from "next/cache";
import { TRPCError } from "@trpc/server";
import { withRLS } from "@/db/createDrizzleClient";
import {
  activityLogs,
  clients,
  invoiceLineItems,
  invoices,
  projects,
} from "@/db/schema";
import { getActiveOrgRole } from "@/db/tenantReferences";
import { calculateTotals } from "../schemas";
import { claimInvoiceNumber, lockInvoiceNumbering } from "./invoiceNumber";

const DAY_MS = 86_400_000;

function copyDueDate(
  source: { dueDate: string | null; createdAt: Date },
  issuedAt: Date,
) {
  if (!source.dueDate) return null;

  const issueDay = Date.parse(source.createdAt.toISOString().slice(0, 10));
  const sourceDays = (Date.parse(source.dueDate) - issueDay) / DAY_MS;
  const days = Number.isFinite(sourceDays) && sourceDays > 0 ? sourceDays : 14;
  const today = Date.parse(issuedAt.toISOString().slice(0, 10));
  return new Date(today + days * DAY_MS).toISOString().slice(0, 10);
}

/** Copy a tenant invoice and its line items to a fresh draft for an active manager. */
export async function duplicateInvoice(
  ctx: { orgId: string; userId: string; role: string },
  sourceId: string,
) {
  const forbidden = () =>
    new TRPCError({
      code: "FORBIDDEN",
      message: "Only owners and admins can duplicate invoices.",
    });
  if (ctx.role !== "owner" && ctx.role !== "admin") throw forbidden();

  const { orgId, userId } = ctx;
  const result = await withRLS(ctx, async (tx) => {
    await lockInvoiceNumbering(tx, orgId);
    const role = await getActiveOrgRole(tx, ctx);
    if (role !== "owner" && role !== "admin") throw forbidden();

    const [source] = await tx
      .select({
        clientId: invoices.clientId,
        projectId: invoices.projectId,
        createdAt: invoices.createdAt,
        dueDate: invoices.dueDate,
        currency: invoices.currency,
        taxRateBasisPoints: invoices.taxRateBasisPoints,
        notes: invoices.notes,
      })
      .from(invoices)
      .where(and(eq(invoices.id, sourceId), eq(invoices.orgId, orgId)))
      // Invoice editing locks this row before replacing the line items.
      .for("share");
    if (!source) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Invoice not found." });
    }

    const [client] = await tx
      .select({ id: clients.id })
      .from(clients)
      .where(
        and(
          eq(clients.id, source.clientId),
          eq(clients.orgId, orgId),
          eq(clients.status, "active"),
          ne(clients.lifecycleStatus, "archived"),
        ),
      )
      .for("share");
    if (!client) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "Restore an active client before duplicating this invoice.",
      });
    }

    if (source.projectId) {
      const [project] = await tx
        .select({ id: projects.id })
        .from(projects)
        .where(
          and(
            eq(projects.id, source.projectId),
            eq(projects.orgId, orgId),
            eq(projects.clientId, client.id),
          ),
        )
        .for("share");
      if (!project) {
        throw new TRPCError({
          code: "CONFLICT",
          message:
            "Link the invoice to a project for this client before duplicating it.",
        });
      }
    }

    const items = await tx
      .select({
        description: invoiceLineItems.description,
        quantity: invoiceLineItems.quantity,
        unitPriceCents: invoiceLineItems.unitPriceCents,
      })
      .from(invoiceLineItems)
      .innerJoin(invoices, eq(invoices.id, invoiceLineItems.invoiceId))
      .where(and(eq(invoices.id, sourceId), eq(invoices.orgId, orgId)));
    const { total } = calculateTotals(
      items.map((item) => ({ ...item, quantity: Number(item.quantity) })),
      source.taxRateBasisPoints ?? 0,
    );
    if (!Number.isInteger(total) || total < 0 || total > 2_147_483_647) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "Adjust the source invoice line items before duplicating it.",
      });
    }

    const number = await claimInvoiceNumber(tx, orgId, "authenticated");
    const issuedAt = new Date();
    const [copy] = await tx
      .insert(invoices)
      .values({
        orgId,
        clientId: client.id,
        projectId: source.projectId,
        number,
        status: "draft",
        createdAt: issuedAt,
        updatedAt: issuedAt,
        dueDate: copyDueDate(source, issuedAt),
        currency: source.currency,
        taxRateBasisPoints: source.taxRateBasisPoints,
        notes: source.notes,
        amountCents: total,
        paidAt: null,
        stripePaymentIntentId: null,
        stripeCheckoutSessionId: null,
        paymentMethod: null,
        pdfUrl: null,
        pdfStorageBucket: null,
        pdfStorageKey: null,
        pdfGeneratedAt: null,
        pdfStatus: "pending",
      })
      .returning({ id: invoices.id });
    if (!copy) throw new Error("Failed to insert invoice copy.");

    if (items.length > 0) {
      await tx
        .insert(invoiceLineItems)
        .values(items.map((item) => ({ ...item, invoiceId: copy.id })));
    }
    await tx.insert(activityLogs).values({
      orgId,
      projectId: source.projectId,
      actorId: userId,
      eventType: "invoice_created",
      // Phase 13 activity RLS limits this event to the team.
      metadata: sql`${JSON.stringify({
        event: "invoice.created",
        invoiceNumber: number,
        invoiceId: copy.id,
        sourceInvoiceId: sourceId,
      })}::jsonb`,
    });
    return copy;
  });

  try {
    revalidateTag(`org-${orgId}-invoices`, { expire: 0 });
    revalidateTag(`org-${orgId}-activity`, { expire: 0 });
  } catch {
    console.error("[duplicateInvoice] Could not invalidate invoice caches");
  }
  return result;
}
