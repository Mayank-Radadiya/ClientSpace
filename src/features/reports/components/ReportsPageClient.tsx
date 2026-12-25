"use client";

import { useMemo, useState } from "react";
import { format, parseISO, subDays } from "date-fns";
import { Download, Printer } from "lucide-react";
import { gooeyToast } from "goey-toast";
import { z } from "zod";
import { PageLayout } from "@/app/(dashboard)/_components/PageLayout";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  formatCsv,
  formatReportAmount,
  partitionInvoicesByCurrency,
} from "../lib/report-format";
import { ReportDetails, type ReportInvoice } from "./ReportDetails";

interface Client {
  id: string;
  companyName: string | null;
  contactName: string | null;
  email: string;
}

interface ReportsPageClientProps {
  clients: Client[];
  invoices: ReportInvoice[];
}

const dateRangeSchema = z.enum(["30", "90", "365", "all"]);

export function ReportsPageClient({
  clients,
  invoices,
}: ReportsPageClientProps) {
  const [dateRange, setDateRange] =
    useState<z.infer<typeof dateRangeSchema>>("all");
  const [selectedClientId, setSelectedClientId] = useState("all");
  const [selectedCurrency, setSelectedCurrency] = useState("");

  const filteredInvoices = useMemo(() => {
    const cutoff =
      dateRange === "all" ? null : subDays(new Date(), Number(dateRange));
    return invoices.filter(
      (invoice) =>
        (selectedClientId === "all" || invoice.clientId === selectedClientId) &&
        (!cutoff || new Date(invoice.createdAt) >= cutoff),
    );
  }, [invoices, dateRange, selectedClientId]);

  const groups = useMemo(
    () => partitionInvoicesByCurrency(filteredInvoices),
    [filteredInvoices],
  );
  const group =
    groups.find(({ currency }) => currency === selectedCurrency) ?? groups[0];
  const selectedClient = clients.find(({ id }) => id === selectedClientId);

  function exportCsv() {
    try {
      const csv = formatCsv([
        [
          "Invoice Number",
          "Client",
          "Due Date",
          "Status",
          "Amount",
          "Currency",
          "Paid Date",
        ],
        ...filteredInvoices.map((invoice) => [
          `INV-${invoice.number}`,
          invoice.client?.companyName ||
            invoice.client?.contactName ||
            invoice.client?.email ||
            "Unknown",
          invoice.dueDate ?? "",
          invoice.status,
          (invoice.amountCents / 100).toFixed(2),
          invoice.currency,
          invoice.paidAt ? format(parseISO(invoice.paidAt), "yyyy-MM-dd") : "",
        ]),
      ]);
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `financial_report_${format(new Date(), "yyyy-MM-dd")}.csv`;
      document.body.append(link);
      try {
        link.click();
      } finally {
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      gooeyToast.success("Report exported to CSV.");
    } catch {
      gooeyToast.error("Unable to export the report. Try again.");
    }
  }

  const metrics = group
    ? [
        {
          label: "Paid revenue",
          amount: group.paidCents,
          detail: `${group.paid.length} paid`,
        },
        {
          label: "Outstanding balance",
          amount: group.outstandingCents,
          detail: `${group.outstanding.length} outstanding`,
        },
        {
          label: "Overdue balance",
          amount: group.overdueCents,
          detail: `${group.overdueCount} overdue`,
        },
        {
          label: "Average issued invoice",
          amount: group.averageIssuedCents,
          detail: `${group.issuedCount} issued`,
        },
      ]
    : [];

  return (
    <PageLayout bleed>
      <style jsx global>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #print-area,
          #print-area * {
            visibility: visible;
          }
          #print-area {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            padding: 20px;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>

      <div id="print-area" className="space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b pb-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              Financial reports
            </h1>
            <p className="text-muted-foreground mt-1 text-sm">
              {group
                ? `Reporting currency: ${group.currency}`
                : "Revenue, outstanding balances, and client billing"}
            </p>
            <p className="hidden text-sm print:block">
              Generated on {format(new Date(), "MMMM d, yyyy")}
            </p>
          </div>
          <div className="no-print flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => window.print()}
              disabled={!group}
            >
              <Printer />
              Print report
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={exportCsv}
              disabled={!group}
            >
              <Download />
              Export CSV
            </Button>
          </div>
          {groups.length > 1 && (
            <p className="no-print text-muted-foreground w-full text-xs">
              The CSV includes all currencies for the selected date range and
              client.
            </p>
          )}
        </header>

        <div className="no-print bg-card flex flex-wrap gap-3 rounded-xl border p-4">
          <div className="space-y-1">
            <Label htmlFor="report-date-range">Invoice date range</Label>
            <Select
              value={dateRange}
              onValueChange={(value) => {
                const result = dateRangeSchema.safeParse(value);
                if (result.success) setDateRange(result.data);
              }}
            >
              <SelectTrigger id="report-date-range">
                <SelectValue>
                  {dateRange === "all" ? "All time" : `Last ${dateRange} days`}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All time</SelectItem>
                <SelectItem value="30">Last 30 days</SelectItem>
                <SelectItem value="90">Last 90 days</SelectItem>
                <SelectItem value="365">Last 365 days</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="min-w-0 space-y-1">
            <Label htmlFor="report-client">Client</Label>
            <Select
              value={selectedClientId}
              onValueChange={(value) => setSelectedClientId(value ?? "all")}
            >
              <SelectTrigger id="report-client" className="max-w-56">
                <SelectValue>
                  {selectedClient?.companyName ||
                    selectedClient?.contactName ||
                    selectedClient?.email ||
                    "All clients"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All clients</SelectItem>
                {clients.map((client) => (
                  <SelectItem key={client.id} value={client.id}>
                    {client.companyName || client.contactName || client.email}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {groups.length > 1 && (
            <div className="space-y-1">
              <Label htmlFor="report-currency">Reporting currency</Label>
              <Select
                value={group?.currency}
                onValueChange={(value) => setSelectedCurrency(value ?? "")}
              >
                <SelectTrigger id="report-currency">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {groups.map(({ currency }) => (
                    <SelectItem key={currency} value={currency}>
                      {currency}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        {group ? (
          <>
            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {metrics.map(({ label, amount, detail }) => (
                <div key={label} className="bg-card rounded-xl border p-4">
                  <dt className="text-muted-foreground text-sm">{label}</dt>
                  <dd className="mt-2 text-xl font-semibold tabular-nums">
                    {amount === null
                      ? "—"
                      : formatReportAmount(amount, group.currency)}
                  </dd>
                  <dd className="text-muted-foreground mt-1 text-xs tabular-nums">
                    {detail}
                  </dd>
                </div>
              ))}
            </dl>
            <ReportDetails
              currency={group.currency}
              paidInvoices={group.paid}
              outstandingInvoices={group.outstanding}
            />
          </>
        ) : (
          <div className="bg-card space-y-3 rounded-xl border p-6">
            <h2 className="font-semibold">
              {invoices.length
                ? "No invoices match these filters"
                : "No invoices yet"}
            </h2>
            {invoices.length > 0 ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setDateRange("all");
                  setSelectedClientId("all");
                }}
              >
                Clear filters
              </Button>
            ) : (
              <p className="text-muted-foreground text-sm">
                Financial reports will appear once you have invoices.
              </p>
            )}
          </div>
        )}
      </div>
    </PageLayout>
  );
}
