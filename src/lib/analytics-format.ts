import { z } from "zod";

export const analyticsStatsSchema = z.object({
  revenueTotalCents: z.number().int(),
  outstandingCents: z.number().int(),
  activeProjects: z.number().int().nonnegative(),
  activeClients: z.number().int().nonnegative(),
});

export type AnalyticsStats = z.infer<typeof analyticsStatsSchema>;

export const revenueSeriesSchema = z.array(
  z.object({
    month: z.string(),
    monthKey: z.string(),
    amountCents: z.number().int(),
  }),
);

export const invoiceAggregateNote =
  "Amounts combine invoice currencies without conversion.";

const invoiceAmount = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const chartAxis = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 2,
});

export function formatInvoiceAggregate(cents: number) {
  return invoiceAmount.format(cents / 100);
}

export function formatAggregateAxis(cents: number) {
  return chartAxis.format(cents / 100);
}

export function getRevenueSeriesState(series: { amountCents: number }[]) {
  if (series.length === 0) return "empty";
  return series.every(({ amountCents }) => amountCents === 0)
    ? "zero"
    : "values";
}
