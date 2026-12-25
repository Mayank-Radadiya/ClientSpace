import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { summarizeInvoiceAmounts } from "../lib/invoice-list";

type CurrencySummary = ReturnType<typeof summarizeInvoiceAmounts>[number];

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
      color: "text-[var(--inv-text-primary)]",
    },
    {
      label: "Paid",
      cents: summary.paidCents,
      count: summary.paid.length,
      color: "text-[var(--inv-status-paid)]",
    },
    {
      label: "Outstanding",
      cents: summary.outstandingCents,
      count: summary.outstanding.length,
      color: "text-[var(--inv-status-pending)]",
    },
    {
      label: "Overdue",
      cents: summary.overdueCents,
      count: summary.overdueCount,
      color: "text-[var(--inv-status-overdue)]",
    },
  ];

  return (
    <section className="rounded-xl border border-(--inv-border) bg-[var(--inv-surface)] p-4">
      <h2 className="mb-3 text-sm font-semibold">{summary.currency} summary</h2>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-4">
        {totals.map(({ label, cents, count, color }) => (
          <div key={label} className="min-w-0">
            <dt className="text-sm text-(--inv-text-secondary)">{label}</dt>
            <dd
              className={cn(
                "mt-1 text-lg font-semibold wrap-break-word tabular-nums",
                color,
              )}
            >
              {formatter.format(cents / 100)}
            </dd>
            <dd className="mt-1 text-xs text-(--inv-text-muted)">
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
  hasRowLimit = false,
}: {
  summaries?: CurrencySummary[];
  loading?: boolean;
  hasRowLimit?: boolean;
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
      {hasRowLimit && (
        <p className="text-sm text-(--inv-text-secondary)">
          Currency totals cover the selected dates within the latest 100 loaded
          invoices.
        </p>
      )}
      {summaries.map((summary) => (
        <CurrencyTotals key={summary.currency} summary={summary} />
      ))}
    </div>
  );
}
