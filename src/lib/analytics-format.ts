import { z } from "zod";

const currencyAmountSchema = z.object({
  currency: z.string().regex(/^[A-Z]{3}$/),
  amountCents: z.number().int(),
});

export type CurrencyAmount = z.infer<typeof currencyAmountSchema>;

export const analyticsStatsSchema = z.object({
  revenueByCurrency: z.array(currencyAmountSchema),
  outstandingByCurrency: z.array(currencyAmountSchema),
  activeProjects: z.number().int().nonnegative(),
  activeClients: z.number().int().nonnegative(),
});

export type AnalyticsStats = z.infer<typeof analyticsStatsSchema>;

export const revenueSeriesSchema = z.array(
  currencyAmountSchema.extend({
    month: z.string(),
    monthKey: z.string(),
  }),
);

export type RevenueSeries = z.infer<typeof revenueSeriesSchema>;

export function getUTCMonthStart(date: Date, offset = 0) {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + offset, 1),
  );
}

export function getCurrencies(amounts: readonly { currency: string }[]) {
  return [...new Set(amounts.map(({ currency }) => currency))].sort();
}

/** Normalize sums returned as numeric strings by PostgreSQL. */
export function toCurrencyAmounts(
  rows: readonly { currency: string; amountCents: string | number | null }[],
): CurrencyAmount[] {
  return rows
    .map(({ currency, amountCents }) => ({
      currency,
      amountCents: Number(amountCents ?? 0),
    }))
    .sort((a, b) => a.currency.localeCompare(b.currency));
}

export function formatCurrencyAmount(cents: number, currency: string) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    currencyDisplay: "code",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

export function formatCurrencyTotals(totals: readonly CurrencyAmount[]) {
  return (
    totals
      .map(({ currency, amountCents }) =>
        formatCurrencyAmount(amountCents, currency),
      )
      .join(" · ") || "—"
  );
}

const chartAxis = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 2,
});

export function formatAggregateAxis(cents: number) {
  return chartAxis.format(cents / 100);
}

export function getRevenueSeriesState(series: { amountCents: number }[]) {
  if (series.length === 0) return "empty";
  return series.every(({ amountCents }) => amountCents === 0)
    ? "zero"
    : "values";
}
