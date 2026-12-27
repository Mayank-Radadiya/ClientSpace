"use client";

import { differenceInDays, format, parseISO, startOfDay } from "date-fns";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatReportAmount, type ReportInvoice } from "../lib/report-format";

function clientName({ client }: ReportInvoice) {
  return (
    client?.companyName ||
    client?.contactName ||
    client?.email ||
    "Unknown client"
  );
}

type DetailsProps = {
  currency: string;
  paidInvoices: ReportInvoice[];
  outstandingInvoices: ReportInvoice[];
};

const chartInk = "var(--muted-foreground)";
const tooltipStyle = {
  background: "var(--popover)",
  color: "var(--popover-foreground)",
  borderColor: "var(--border-strong)",
  borderRadius: "var(--radius)",
  boxShadow: "var(--shadow-popover)",
  fontSize: 12,
};
const tooltipItemStyle = { color: "var(--popover-foreground)" };

export function ReportDetails(props: DetailsProps) {
  return (
    <Tabs defaultValue="revenue">
      <TabsList className="no-print [&_[data-active]]:bg-accent-blue-soft h-auto max-w-full flex-wrap gap-1 [&_[data-slot=tab-indicator]]:hidden pointer-coarse:[&_[role=tab]]:min-h-11">
        <TabsTrigger value="revenue">Paid revenue</TabsTrigger>
        <TabsTrigger value="aging">Outstanding aging</TabsTrigger>
        <TabsTrigger value="clients">Client rankings</TabsTrigger>
      </TabsList>
      <div className="bg-card mt-3 min-w-0 rounded-xl border p-4 shadow-(--shadow-panel)">
        <TabsContent value="revenue">
          <PaidRevenue
            currency={props.currency}
            paidInvoices={props.paidInvoices}
          />
        </TabsContent>
        <TabsContent value="aging">
          <OutstandingAging
            currency={props.currency}
            outstandingInvoices={props.outstandingInvoices}
          />
        </TabsContent>
        <TabsContent value="clients">
          <ClientRankings {...props} />
        </TabsContent>
      </div>
    </Tabs>
  );
}

function PaidRevenue({
  currency,
  paidInvoices,
}: Pick<DetailsProps, "currency" | "paidInvoices">) {
  const months = new Map<string, number>();
  for (const invoice of paidInvoices) {
    if (!invoice.paidAt) continue;
    const month = format(parseISO(invoice.paidAt), "yyyy-MM");
    months.set(month, (months.get(month) ?? 0) + invoice.amountCents);
  }
  const monthSeries = Array.from(months)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, amountCents]) => ({
      month: format(parseISO(month), "MMM yyyy"),
      amountCents,
    }));
  const recentPaid = [...paidInvoices]
    .sort((a, b) => (b.paidAt ?? "").localeCompare(a.paidAt ?? ""))
    .slice(0, 5);

  return (
    <section className="space-y-4">
      <h2 className="font-semibold">Paid invoices</h2>
      {monthSeries.length > 0 ? (
        <div className="no-print w-full tabular-nums">
          <ResponsiveContainer width="100%" height={256}>
            <AreaChart
              data={monthSeries}
              margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
            >
              <CartesianGrid vertical={false} stroke="var(--border-strong)" />
              <XAxis
                dataKey="month"
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 12, fill: chartInk }}
                minTickGap={16}
              />
              <YAxis
                tickLine={false}
                tickFormatter={(cents: number) =>
                  (cents / 100).toLocaleString("en-US")
                }
                axisLine={false}
                tick={{ fontSize: 12, fill: chartInk }}
              />
              <Tooltip
                isAnimationActive={false}
                contentStyle={tooltipStyle}
                itemStyle={tooltipItemStyle}
                formatter={(value) => [
                  formatReportAmount(Number(value), currency),
                  "Paid",
                ]}
              />
              <Area
                type="monotone"
                dataKey="amountCents"
                stroke="var(--accent-blue)"
                fill="var(--accent-blue-soft)"
                isAnimationActive={false}
                dot={{
                  r: 4,
                  fill: "var(--accent-blue)",
                  stroke: "var(--card)",
                }}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="text-muted-foreground text-sm">
          {recentPaid.length
            ? "No payment dates available to chart."
            : "No paid invoices for this selection."}
        </p>
      )}

      {recentPaid.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm tabular-nums">
            <caption className="sr-only">
              Recent paid invoices in {currency}
            </caption>
            <thead className="text-muted-foreground bg-muted/50 text-xs">
              <tr className="border-b">
                <th scope="col" className="p-2">
                  Invoice
                </th>
                <th scope="col" className="p-2">
                  Client
                </th>
                <th scope="col" className="hidden p-2 sm:table-cell">
                  Paid on
                </th>
                <th scope="col" className="p-2 text-right">
                  Amount
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {recentPaid.map((invoice) => {
                const paidDate = invoice.paidAt
                  ? format(parseISO(invoice.paidAt), "MMM d, yyyy")
                  : "—";
                return (
                  <tr key={invoice.id}>
                    <td className="p-2 tabular-nums">
                      <span className="font-mono">INV-{invoice.number}</span>
                      <span className="text-muted-foreground block text-xs sm:hidden">
                        {paidDate}
                      </span>
                    </td>
                    <td className="p-2 wrap-anywhere">{clientName(invoice)}</td>
                    <td className="hidden p-2 whitespace-nowrap tabular-nums sm:table-cell">
                      {paidDate}
                    </td>
                    <td className="p-2 text-right whitespace-nowrap tabular-nums">
                      {formatReportAmount(invoice.amountCents, currency)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function OutstandingAging({
  currency,
  outstandingInvoices,
}: Pick<DetailsProps, "currency" | "outstandingInvoices">) {
  let currentCents = 0;
  let firstMonthCents = 0;
  let secondMonthCents = 0;
  let laterCents = 0;
  const today = startOfDay(new Date());
  for (const { dueDate, amountCents } of outstandingInvoices) {
    const daysPastDue = dueDate
      ? differenceInDays(today, startOfDay(parseISO(dueDate)))
      : 0;
    if (daysPastDue <= 0) currentCents += amountCents;
    else if (daysPastDue <= 30) firstMonthCents += amountCents;
    else if (daysPastDue <= 60) secondMonthCents += amountCents;
    else laterCents += amountCents;
  }
  const buckets = [
    {
      name: "Current or no due date",
      short: "Current",
      amountCents: currentCents,
    },
    {
      name: "1–30 days overdue",
      short: "1–30 days",
      amountCents: firstMonthCents,
    },
    {
      name: "31–60 days overdue",
      short: "31–60 days",
      amountCents: secondMonthCents,
    },
    { name: "61+ days overdue", short: "61+ days", amountCents: laterCents },
  ];
  const totalCents =
    currentCents + firstMonthCents + secondMonthCents + laterCents;

  return (
    <section className="space-y-4">
      <h2 className="font-semibold">Outstanding aging</h2>
      {outstandingInvoices.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          No outstanding invoices for this selection.
        </p>
      ) : (
        <>
          <dl className="max-w-md divide-y text-sm">
            {buckets.map(({ name, amountCents }) => (
              <div key={name} className="flex justify-between gap-2 py-2">
                <dt>{name}</dt>
                <dd className="text-right whitespace-nowrap tabular-nums">
                  {formatReportAmount(amountCents, currency)}
                  {totalCents > 0 && (
                    <span className="text-muted-foreground ml-2">
                      {((amountCents / totalCents) * 100).toFixed(1)}%
                    </span>
                  )}
                </dd>
              </div>
            ))}
          </dl>
          {buckets.some(({ amountCents }) => amountCents !== 0) && (
            <div className="no-print w-full max-w-lg tabular-nums">
              <ResponsiveContainer width="100%" height={224}>
                <BarChart data={buckets}>
                  <CartesianGrid
                    vertical={false}
                    stroke="var(--border-strong)"
                  />
                  <XAxis
                    dataKey="short"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 12, fill: chartInk }}
                  />
                  <YAxis
                    tickLine={false}
                    tickFormatter={(cents: number) =>
                      (cents / 100).toLocaleString("en-US")
                    }
                    axisLine={false}
                    tick={{ fontSize: 12, fill: chartInk }}
                  />
                  <Tooltip
                    isAnimationActive={false}
                    cursor={{ fill: "var(--muted)" }}
                    contentStyle={tooltipStyle}
                    itemStyle={tooltipItemStyle}
                    formatter={(value) => [
                      formatReportAmount(Number(value), currency),
                      "Outstanding",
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
        </>
      )}
    </section>
  );
}

function ClientRankings({
  currency,
  paidInvoices,
  outstandingInvoices,
}: DetailsProps) {
  const clients = new Map<
    string,
    { name: string; paidCents: number; outstandingCents: number }
  >();
  for (const invoice of [...paidInvoices, ...outstandingInvoices]) {
    const client = clients.get(invoice.clientId) ?? {
      name: clientName(invoice),
      paidCents: 0,
      outstandingCents: 0,
    };
    if (invoice.status === "paid") client.paidCents += invoice.amountCents;
    else client.outstandingCents += invoice.amountCents;
    clients.set(invoice.clientId, client);
  }
  const rankedClients = Array.from(clients, ([id, client]) => ({
    id,
    ...client,
    totalCents: client.paidCents + client.outstandingCents,
  }))
    .sort((a, b) => b.totalCents - a.totalCents)
    .slice(0, 10);

  return (
    <section className="space-y-4">
      <h2 className="font-semibold">Top clients by issued invoice amount</h2>
      {rankedClients.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          No issued invoices for this selection.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm tabular-nums">
            <caption className="sr-only">
              Client invoice amounts in {currency}
            </caption>
            <thead className="text-muted-foreground bg-muted/50 text-xs">
              <tr className="border-b">
                <th scope="col" className="p-2">
                  Rank
                </th>
                <th scope="col" className="p-2">
                  Client
                </th>
                <th scope="col" className="p-2 text-right">
                  Paid
                </th>
                <th scope="col" className="p-2 text-right">
                  Outstanding
                </th>
                <th scope="col" className="p-2 text-right">
                  Total
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rankedClients.map((client, index) => (
                <tr key={client.id}>
                  <td className="p-2 tabular-nums">{index + 1}</td>
                  <td className="p-2">{client.name}</td>
                  <td className="p-2 text-right whitespace-nowrap tabular-nums">
                    {formatReportAmount(client.paidCents, currency)}
                  </td>
                  <td className="p-2 text-right whitespace-nowrap tabular-nums">
                    {formatReportAmount(client.outstandingCents, currency)}
                  </td>
                  <td className="p-2 text-right font-semibold whitespace-nowrap tabular-nums">
                    {formatReportAmount(client.totalCents, currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
