import { z } from "zod";
import type { RouterOutputs } from "@/trpc/client";
import {
  formatCsv,
  partitionInvoicesByCurrency,
} from "@/features/reports/lib/report-format";

export type InvoiceListResult = RouterOutputs["invoices"]["list"];
export type ListedInvoice = InvoiceListResult["items"][number];

export const invoiceDateRanges = {
  all: "All dates",
  week: "This week",
  month: "This month",
  quarter: "This quarter",
  custom: "Custom range",
} as const;

type BoundedInvoiceRange =
  | { preset: "week" | "month" | "quarter" }
  | { preset: "custom"; from: string; to: string };

export type InvoiceDateRange = { preset: "all" } | BoundedInvoiceRange;

export const customInvoiceRangeSchema = z
  .object({ from: z.iso.date(), to: z.iso.date() })
  .refine(({ from, to }) => from <= to);

export function dateBounds(
  range: BoundedInvoiceRange,
  now: Date,
): [Date, Date] {
  const year = now.getFullYear();
  const month = now.getMonth();

  switch (range.preset) {
    case "week": {
      const monday = now.getDate() - ((now.getDay() + 6) % 7);
      return [new Date(year, month, monday), new Date(year, month, monday + 7)];
    }
    case "month":
      return [new Date(year, month, 1), new Date(year, month + 1, 1)];
    case "quarter": {
      const firstMonth = month - (month % 3);
      return [new Date(year, firstMonth, 1), new Date(year, firstMonth + 3, 1)];
    }
    case "custom": {
      const start = new Date(`${range.from}T00:00:00`);
      const end = new Date(`${range.to}T00:00:00`);
      end.setDate(end.getDate() + 1);
      return [start, end];
    }
  }
}

export function filterInvoicesByDate<T extends { createdAt: Date | string }>(
  invoices: readonly T[],
  range: InvoiceDateRange,
  now: Date,
) {
  if (range.preset === "all") return invoices;

  const [start, end] = dateBounds(range, now);
  return invoices.filter(({ createdAt }) => {
    const created =
      typeof createdAt === "string" ? new Date(createdAt) : createdAt;
    return created >= start && created < end;
  });
}

export { partitionInvoicesByCurrency as summarizeInvoiceAmounts };

type InvoiceCsvRow = Pick<
  ListedInvoice,
  "number" | "dueDate" | "amountCents" | "currency" | "status"
> & { client: ListedInvoice["client"] | null };

export function formatInvoiceListCsv(invoices: readonly InvoiceCsvRow[]) {
  return formatCsv([
    ["Invoice Number", "Client", "Due Date", "Amount", "Currency", "Status"],
    ...invoices.map((invoice) => [
      `INV-${invoice.number}`,
      invoice.client?.companyName ||
        invoice.client?.contactName ||
        invoice.client?.email ||
        "Unknown",
      invoice.dueDate ?? "",
      invoice.amountCents / 100,
      invoice.currency,
      invoice.status,
    ]),
  ]);
}
