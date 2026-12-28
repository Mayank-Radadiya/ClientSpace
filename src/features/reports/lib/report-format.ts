import {
  effectiveInvoiceStatus,
  utcInvoiceDay,
} from "@/features/invoices/schemas";
import { format, parseISO, subDays } from "date-fns";
import { z } from "zod";

export interface ReportInvoice {
  id: string;
  number: number;
  clientId: string;
  status: string;
  amountCents: number;
  currency: string;
  dueDate: string | null;
  createdAt: string;
  paidAt: string | null;
  client?: {
    companyName: string | null;
    contactName: string | null;
    email: string;
  } | null;
}

type InvoiceAmount = {
  dueDate?: string | null;
  amountCents: number;
  currency: string;
  status: string;
};

function isOutstandingInvoice({ status }: { status: string }) {
  return status === "sent" || status === "overdue";
}

export function partitionInvoicesByCurrency<T extends InvoiceAmount>(
  invoices: readonly T[],
) {
  const today = utcInvoiceDay();
  const groups = new Map<string, T[]>();
  for (const invoice of invoices) {
    const group = groups.get(invoice.currency);
    if (group) group.push(invoice);
    else groups.set(invoice.currency, [invoice]);
  }

  return Array.from(groups, ([currency, currencyInvoices]) => {
    const paid = currencyInvoices.filter(({ status }) => status === "paid");
    const outstanding = currencyInvoices.filter(isOutstandingInvoice);
    const overdue = outstanding.filter(
      ({ status, dueDate }) =>
        effectiveInvoiceStatus(status, dueDate, today) === "overdue",
    );
    const sum = (rows: T[]) =>
      rows.reduce((total, invoice) => total + invoice.amountCents, 0);
    const paidCents = sum(paid);
    const outstandingCents = sum(outstanding);
    const issuedCount = paid.length + outstanding.length;

    return {
      currency,
      paid,
      outstanding,
      overdueCount: overdue.length,
      paidCents,
      outstandingCents,
      overdueCents: sum(overdue),
      issuedCount,
      averageIssuedCents: issuedCount
        ? Math.round((paidCents + outstandingCents) / issuedCount)
        : null,
    };
  }).sort((a, b) => a.currency.localeCompare(b.currency));
}

export function formatReportAmount(cents: number, currency: string) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    currencyDisplay: "code",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

export function escapeCsvField(value: string) {
  // Quoting keeps the value in one cell but does not prevent formula parsing.
  const safeValue = /^[\t\r\n]|^\s*[=+@-]/u.test(value) ? "'" + value : value;
  return '"' + safeValue.replaceAll('"', '""') + '"';
}

type CsvField = string | number;

function serializeCsvField(value: CsvField) {
  if (typeof value === "string") return escapeCsvField(value);
  if (!Number.isFinite(value))
    throw new RangeError("CSV numbers must be finite");
  return String(value);
}

export function formatCsv(rows: readonly (readonly CsvField[])[]) {
  return rows.map((row) => row.map(serializeCsvField).join(",")).join("\r\n");
}

export const reportDateRangeSchema = z.enum(["30", "90", "365", "all"]);

export function filterReportInvoices(
  invoices: readonly ReportInvoice[],
  dateRange: z.infer<typeof reportDateRangeSchema>,
  clientId: string,
  now: Date,
) {
  const cutoff = dateRange === "all" ? null : subDays(now, Number(dateRange));
  return invoices.filter(
    (invoice) =>
      (clientId === "all" || invoice.clientId === clientId) &&
      (!cutoff || new Date(invoice.createdAt) >= cutoff),
  );
}

const invoiceCentsSchema = z.number().int();

export function formatInvoiceReportCsv(invoices: readonly ReportInvoice[]) {
  return formatCsv([
    [
      "Invoice Number",
      "Client",
      "Due Date",
      "Status",
      "Amount",
      "Currency",
      "Paid Date",
    ],
    ...invoices.map((invoice) => [
      `INV-${invoice.number}`,
      invoice.client?.companyName ||
        invoice.client?.contactName ||
        invoice.client?.email ||
        "Unknown",
      invoice.dueDate ?? "",
      effectiveInvoiceStatus(invoice.status, invoice.dueDate),
      invoiceCentsSchema.parse(invoice.amountCents) / 100,
      invoice.currency,
      invoice.paidAt ? format(parseISO(invoice.paidAt), "yyyy-MM-dd") : "",
    ]),
  ]);
}
