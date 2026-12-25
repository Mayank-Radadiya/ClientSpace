type InvoiceAmount = {
  amountCents: number;
  currency: string;
  status: string;
};

export function isOutstandingInvoice({ status }: { status: string }) {
  return status === "sent" || status === "overdue";
}

export function partitionInvoicesByCurrency<T extends InvoiceAmount>(
  invoices: readonly T[],
) {
  const groups = new Map<string, T[]>();
  for (const invoice of invoices) {
    const group = groups.get(invoice.currency);
    if (group) group.push(invoice);
    else groups.set(invoice.currency, [invoice]);
  }

  return Array.from(groups, ([currency, currencyInvoices]) => {
    const paid = currencyInvoices.filter(({ status }) => status === "paid");
    const outstanding = currencyInvoices.filter(isOutstandingInvoice);
    const overdue = outstanding.filter(({ status }) => status === "overdue");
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

export function formatCsv(rows: readonly (readonly string[])[]) {
  return rows.map((row) => row.map(escapeCsvField).join(",")).join("\r\n");
}
