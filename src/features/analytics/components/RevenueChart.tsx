"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { trpc } from "@/lib/trpc/client";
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
  formatInvoiceAggregate,
  getRevenueSeriesState,
  invoiceAggregateNote,
  revenueSeriesSchema,
} from "@/lib/analytics-format";
import { QueryError } from "@/components/global/QueryError";

export function RevenueChart() {
  const query = trpc.analytics.getRevenueChart.useQuery();
  const series = revenueSeriesSchema.safeParse(query.data);
  const seriesState = series.success
    ? getRevenueSeriesState(series.data)
    : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Paid invoice amounts (last 12 months)</CardTitle>
        <CardDescription>{invoiceAggregateNote}</CardDescription>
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
        ) : seriesState === "empty" ? (
          <p className="text-muted-foreground text-sm">
            No paid invoices recorded in the last 12 months.
          </p>
        ) : seriesState === "zero" ? (
          <p className="text-muted-foreground text-sm tabular-nums">
            Paid invoice amounts total 0.00 for every recorded month.
          </p>
        ) : (
          <div className="w-full">
            <ResponsiveContainer width="100%" height={224}>
              <BarChart
                data={series.data}
                margin={{ top: 8, right: 8, left: 8, bottom: 8 }}
              >
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                <XAxis
                  dataKey="month"
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 12 }}
                  minTickGap={24}
                />
                <YAxis
                  tickFormatter={formatAggregateAxis}
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 12 }}
                />
                <Tooltip
                  formatter={(value) => [
                    formatInvoiceAggregate(Number(value)),
                    "Unconverted amount",
                  ]}
                />
                <Bar
                  dataKey="amountCents"
                  className="fill-primary"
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
