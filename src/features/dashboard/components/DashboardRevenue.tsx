"use client";

import { CalendarDays } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { QueryError } from "@/components/global/QueryError";
import {
  formatAggregateAxis,
  formatCurrencyAmount,
  getRevenueSeriesState,
  revenueSeriesSchema,
  type RevenueSeries,
} from "@/lib/analytics-format";
import { trpc } from "@/trpc/client";
import {
  RevenueCurrency,
  useRevenueCurrency,
} from "@/features/analytics/components/RevenueCurrency";

function RevenueTooltip({
  active,
  payload,
  label,
  currency,
}: {
  active?: boolean;
  payload?: Array<{ value: number }>;
  label?: string;
  currency: string;
}) {
  if (!active || !payload?.[0]) return null;

  return (
    <div className="bg-popover text-popover-foreground rounded-lg border px-3 py-2 text-xs shadow-sm">
      <p className="text-muted-foreground">{label}</p>
      <p className="mt-1 font-semibold tabular-nums">
        {formatCurrencyAmount(payload[0].value, currency)}
      </p>
    </div>
  );
}

const tick = { fontSize: 11, fill: "var(--muted-foreground)" };
const initialDimensions = { width: 320, height: 208 };

function RevenuePlot({
  data,
  currency,
}: {
  data: RevenueSeries;
  currency: string;
}) {
  return (
    <div className="h-52 min-w-0">
      <ResponsiveContainer
        width="100%"
        height="100%"
        initialDimension={initialDimensions}
      >
        <BarChart
          data={data}
          margin={{ top: 12, right: 12, left: 0, bottom: 0 }}
        >
          <CartesianGrid
            vertical={false}
            stroke="var(--border)"
            strokeDasharray="3 3"
          />
          <XAxis
            dataKey="month"
            tickLine={false}
            axisLine={false}
            tick={tick}
            minTickGap={24}
          />
          <YAxis
            tickFormatter={formatAggregateAxis}
            tickLine={false}
            axisLine={false}
            tick={tick}
            width={42}
          />
          <Tooltip
            content={<RevenueTooltip currency={currency} />}
            cursor={false}
          />
          <Bar
            dataKey="amountCents"
            name={currency}
            fill="var(--foreground)"
            fillOpacity={0.78}
            maxBarSize={28}
            radius={[14, 14, 14, 14]}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function DashboardRevenue() {
  const query = trpc.analytics.getRevenueChart.useQuery();
  const revenue = revenueSeriesSchema.safeParse(query.data);
  const { currencies, currency, setCurrency, points } = useRevenueCurrency(
    revenue.data ?? [],
  );
  const state = getRevenueSeriesState(points);

  return (
    <Card className="min-w-0 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 className="text-base font-semibold">Revenue overview</h2>
        <div className="flex flex-wrap items-center gap-2">
          <RevenueCurrency
            currencies={currencies}
            currency={currency}
            onChange={setCurrency}
          />
          <span className="text-muted-foreground inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs">
            <CalendarDays aria-hidden="true" className="size-3.5" /> Last 12
            months
          </span>
        </div>
      </div>
      <p className="text-muted-foreground mt-1 text-xs">
        {currency && currencies.length === 1
          ? `Paid invoices in ${currency}`
          : "Paid invoices"}
      </p>
      <div className="mt-4">
        {query.isLoading ? (
          <Skeleton className="h-52" />
        ) : query.isError || !revenue.success ? (
          <QueryError
            message="Unable to load monthly paid invoice amounts."
            onRetry={() => void query.refetch()}
            isRetrying={query.isFetching}
          />
        ) : state === "empty" || !currency ? (
          <p className="text-muted-foreground py-6 text-sm">
            No paid invoices recorded in the last 12 months.
          </p>
        ) : state === "zero" ? (
          <p className="text-muted-foreground py-6 text-sm tabular-nums">
            Paid invoice amounts total {formatCurrencyAmount(0, currency)} for
            every recorded month.
          </p>
        ) : (
          <RevenuePlot data={points} currency={currency} />
        )}
      </div>
    </Card>
  );
}
