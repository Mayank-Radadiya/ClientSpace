"use client";

import { useId, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { trpc } from "@/trpc/client";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  formatAggregateAxis,
  formatCurrencyAmount,
  getUTCMonthStart,
  getRevenueSeriesState,
  revenueSeriesSchema,
} from "@/lib/analytics-format";
import { QueryError } from "@/components/global/QueryError";
import { RevenueCurrency, useRevenueCurrency } from "./RevenueCurrency";

const initialDimensions = { width: 320, height: 224 };

export function RevenueChart() {
  const periodId = useId();
  const [period, setPeriod] = useState("12");
  const query = trpc.analytics.getRevenueChart.useQuery();
  const series = revenueSeriesSchema.safeParse(query.data);
  const firstMonth = getUTCMonthStart(new Date(), 1 - Number(period))
    .toISOString()
    .slice(0, 7);
  const { currencies, currency, setCurrency, points } = useRevenueCurrency(
    series.data ?? [],
  );
  const months = points.filter(
    ({ monthKey }) => period === "12" || monthKey >= firstMonth,
  );
  const seriesState = getRevenueSeriesState(months);

  return (
    <Card className="min-w-0">
      <CardHeader className="flex flex-wrap items-start justify-between gap-3 border-b">
        <div className="space-y-1">
          <CardTitle>Paid invoice amounts</CardTitle>
          {currency && currencies.length === 1 && (
            <CardDescription>Currency: {currency}</CardDescription>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RevenueCurrency
            currencies={currencies}
            currency={currency}
            onChange={setCurrency}
          />
          <label
            htmlFor={periodId}
            className="text-muted-foreground text-xs font-medium"
          >
            Period
          </label>
          <select
            id={periodId}
            value={period}
            onChange={(event) => setPeriod(event.target.value)}
            className="border-control bg-background enabled:hover:border-accent-blue focus-visible:outline-ring min-h-9 min-w-0 rounded-md border px-2.5 text-sm tabular-nums shadow-(--shadow-control) focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 pointer-coarse:min-h-11"
          >
            <option value="3">Last 3 calendar months</option>
            <option value="6">Last 6 calendar months</option>
            <option value="12">Last 12 months</option>
          </select>
        </div>
      </CardHeader>
      <CardContent>
        {query.isLoading ? (
          <Skeleton className="h-56 w-full" />
        ) : query.isError || !series.success ? (
          <QueryError
            message="Unable to load monthly paid invoice amounts."
            onRetry={() => void query.refetch()}
            isRetrying={query.isFetching}
          />
        ) : seriesState === "empty" || !currency ? (
          <p className="text-muted-foreground text-sm">
            No paid invoices recorded in this period.
          </p>
        ) : seriesState === "zero" ? (
          <p className="text-muted-foreground text-sm tabular-nums">
            Paid invoice amounts total {formatCurrencyAmount(0, currency)} for
            every recorded month.
          </p>
        ) : (
          <div className="w-full tabular-nums">
            <ResponsiveContainer
              width="100%"
              height={224}
              initialDimension={initialDimensions}
            >
              <BarChart
                data={months}
                margin={{ top: 8, right: 8, left: 0, bottom: 8 }}
              >
                <CartesianGrid vertical={false} stroke="var(--border-strong)" />
                <XAxis
                  dataKey="month"
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
                  minTickGap={24}
                />
                <YAxis
                  tickFormatter={formatAggregateAxis}
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
                />
                <Tooltip
                  isAnimationActive={false}
                  cursor={{ fill: "var(--muted)" }}
                  contentStyle={{
                    background: "var(--popover)",
                    color: "var(--popover-foreground)",
                    borderColor: "var(--border-strong)",
                    borderRadius: "var(--radius)",
                    boxShadow: "var(--shadow-popover)",
                    fontSize: 12,
                  }}
                  itemStyle={{ color: "var(--popover-foreground)" }}
                  formatter={(value) => [
                    formatCurrencyAmount(Number(value), currency),
                    "Paid amount",
                  ]}
                />
                <Bar
                  dataKey="amountCents"
                  fill="var(--control)"
                  activeBar={{ fill: "var(--accent-blue)" }}
                  isAnimationActive={false}
                  maxBarSize={48}
                  radius={[6, 6, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
