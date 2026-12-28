import { Skeleton } from "@/components/ui/skeleton";
import type { InvoiceListResult } from "../lib/invoice-list";

type CurrencySummary = InvoiceListResult["summaries"][number];

function CurrencyTotals({ summary }: { summary: CurrencySummary }) {
  const formatter = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: summary.currency,
  });

  const totals = [
    {
      label: "Total invoiced",
      cents: summary.paidCents + summary.outstandingCents,
      count: summary.issuedCount,
    },
    {
      label: "Paid",
      cents: summary.paidCents,
      count: summary.paidCount,
    },
    {
      label: "Outstanding",
      cents: summary.outstandingCents,
      count: summary.outstandingCount,
    },
    {
      label: "Overdue",
      cents: summary.overdueCents,
      count: summary.overdueCount,
    },
  ];

  return (
    <section className="bg-card rounded-xl border p-4">
      <h2 className="mb-3 text-sm font-semibold">{summary.currency} summary</h2>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-4">
        {totals.map(({ label, cents, count }) => (
          <div key={label} className="min-w-0">
            <dt className="text-muted-foreground text-sm">{label}</dt>
            <dd className="mt-1 text-base font-semibold wrap-anywhere tabular-nums">
              {formatter.format(cents / 100)}
            </dd>
            <dd className="text-muted-foreground mt-1 text-xs">
              {count} {count === 1 ? "invoice" : "invoices"}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function InvoiceFinancialSummary({
  summaries = [],
  loading = false,
}: {
  summaries?: CurrencySummary[];
  loading?: boolean;
}) {
  if (loading) {
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-hidden="true">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-20" />
        ))}
      </div>
    );
  }

  if (!summaries.length) return null;

  return (
    <div className="space-y-3">
      {summaries.map((summary) => (
        <CurrencyTotals key={summary.currency} summary={summary} />
      ))}
    </div>
  );
}
