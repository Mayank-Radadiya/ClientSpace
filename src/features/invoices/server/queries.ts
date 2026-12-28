import { getActiveOrgRole } from "@/db/tenantReferences";
import { withRLS } from "@/db/createDrizzleClient";
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { invoices } from "@/db/schema";
import {
  effectiveInvoiceStatus,
  PAYABLE_INVOICE_STATUSES,
  utcInvoiceDay,
  type InvoiceStatus,
} from "../schemas";
import { getInvoicePage, statusExpression } from "./invoice-page";

/** Compatibility list for consumers that still require an array. */
export async function getInvoiceList(
  orgId: string,
  userId: string,
  status?: InvoiceStatus,
  clientId?: string,
  projectId?: string,
) {
  const input = { status, clientId, projectId };
  const page = await getInvoicePage(orgId, userId, input);
  const rows = page.items;
  let cursor = page.nextCursor;
  while (cursor) {
    const next = await getInvoicePage(orgId, userId, { ...input, cursor });
    rows.push(...next.items);
    cursor = next.nextCursor;
  }
  return rows;
}

/** Read current invoice and document state under the caller's RLS scope. */
export async function getInvoiceDetail(
  orgId: string,
  userId: string,
  invoiceId: string,
) {
  const ctx = { orgId, userId };
  const role = await withRLS(ctx, (tx) => getActiveOrgRole(tx, ctx));
  if (!role) return null;
  const where = and(
    eq(invoices.id, invoiceId),
    eq(invoices.orgId, orgId),
    role === "client" ? ne(invoices.status, "draft") : undefined,
  );
  return withRLS(ctx, async (tx) => {
    const invoice = await tx.query.invoices.findFirst({
      where,
      columns: {
        id: true,
        orgId: true,
        clientId: true,
        projectId: true,
        number: true,
        status: true,
        dueDate: true,
        currency: true,
        amountCents: true,
        taxRateBasisPoints: true,
        notes: true,
        pdfUrl: true,
        pdfStatus: true,
        pdfGeneratedAt: true,
        createdAt: true,
        updatedAt: true,
      },
      with: {
        client: {
          columns: {
            id: true,
            companyName: true,
            email: true,
            contactName: true,
          },
        },
        lineItems: {
          columns: {
            id: true,
            description: true,
            quantity: true,
            unitPriceCents: true,
          },
        },
      },
    });
    return invoice
      ? {
          ...invoice,
          status: effectiveInvoiceStatus(invoice.status, invoice.dueDate),
        }
      : null;
  });
}

/** Read live project totals by invoice currency, preserving single-currency totals. */
export async function getProjectFinancialsCached(
  orgId: string,
  userId: string,
  projectId: string,
) {
  const ctx = { orgId, userId };
  const groups = await withRLS(ctx, async (tx) => {
    const role = await getActiveOrgRole(tx, ctx);
    if (!role) return [];

    return tx
      .select({
        currency: invoices.currency,
        totalBilled: sql<number>`COALESCE(SUM(${invoices.amountCents}), 0)`,
        totalPaid: sql<number>`COALESCE(SUM(CASE WHEN ${invoices.status} = 'paid' THEN ${invoices.amountCents} ELSE 0 END), 0)`,
        outstanding: sql<number>`COALESCE(SUM(CASE WHEN ${inArray(invoices.status, PAYABLE_INVOICE_STATUSES)} THEN ${invoices.amountCents} ELSE 0 END), 0)`,
        overdueAmount: sql<number>`COALESCE(SUM(CASE WHEN ${statusExpression(utcInvoiceDay())} = 'overdue' THEN ${invoices.amountCents} ELSE 0 END), 0)`,
        invoiceCount: sql<number>`COUNT(*)`,
      })
      .from(invoices)
      .where(
        and(
          eq(invoices.orgId, orgId),
          eq(invoices.projectId, projectId),
          role === "client" ? ne(invoices.status, "draft") : undefined,
        ),
      )
      .groupBy(invoices.currency)
      .orderBy(sql`${invoices.currency}::text`);
  });

  const summaries = groups.map((group) => ({
    currency: group.currency,
    totalBilled: Number(group.totalBilled),
    totalPaid: Number(group.totalPaid),
    outstanding: Number(group.outstanding),
    overdueAmount: Number(group.overdueAmount),
    invoiceCount: Number(group.invoiceCount),
  }));
  const singleCurrency = summaries.length <= 1;
  const first = summaries[0];

  return {
    summaries,
    invoiceCount: summaries.reduce(
      (count, group) => count + group.invoiceCount,
      0,
    ),
    // A project-wide money value is undefined for mixed currencies without an FX basis.
    totalBilled: singleCurrency ? (first?.totalBilled ?? 0) : null,
    totalPaid: singleCurrency ? (first?.totalPaid ?? 0) : null,
    outstanding: singleCurrency ? (first?.outstanding ?? 0) : null,
    overdueAmount: singleCurrency ? (first?.overdueAmount ?? 0) : null,
  };
}
