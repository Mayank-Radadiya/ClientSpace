"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { formatPortalDate } from "../lib/calendar";
import { getPortalPdfState } from "../lib/invoice-pdf";
import { ChevronRight, Download } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { formatCents, type Currency } from "@/features/invoices/schemas";

type ClientInvoice = {
  id: string;
  number: number;
  status: string;
  dueDate: string | null;
  amountCents: number;
  currency: Currency;
  pdfStatus?: string;
  pdfSignedUrl?: string | null;
};

interface ClientInvoiceListProps {
  invoices: ClientInvoice[];
  emptyMessage?: string;
}

function InvoiceStatus({ status }: { status: string }) {
  const variants = {
    paid: "success",
    overdue: "error",
    sent: "warning",
  } as const;
  const variant =
    status === "paid" || status === "overdue" || status === "sent"
      ? variants[status]
      : "secondary";

  return (
    <Badge dot variant={variant} className="whitespace-nowrap">
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </Badge>
  );
}

function InvoiceLink({ invoice }: { invoice: ClientInvoice }) {
  return (
    <Link
      href={`/portal/invoices/${invoice.id}`}
      className="focus-visible:after:ring-ring font-mono font-medium wrap-anywhere tabular-nums after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-inset"
    >
      INV-{invoice.number}
    </Link>
  );
}

function InvoiceDownload({ invoice }: { invoice: ClientInvoice }) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const state = getPortalPdfState(invoice.pdfStatus, invoice.pdfSignedUrl);
  if (state === "preparing")
    return (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={refreshing}
        aria-label={`Refresh PDF status for invoice ${invoice.number}`}
        className="relative z-10"
        onClick={() => startRefresh(() => router.refresh())}
      >
        {refreshing ? "Checking…" : "Preparing PDF · Refresh"}
      </Button>
    );
  if (state !== "download")
    return (
      <span className="text-muted-foreground text-xs">
        {state === "failed" ? "PDF generation failed" : "PDF unavailable"}
      </span>
    );

  return (
    <a
      href={`/api/invoices/${invoice.id}/pdf`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Download PDF for invoice ${invoice.number}`}
      className="hover:bg-muted focus-visible:ring-ring relative z-10 inline-flex size-8 items-center justify-center rounded-md focus-visible:ring-2 pointer-coarse:size-11"
    >
      <Download aria-hidden="true" className="size-4" />
    </a>
  );
}

function invoiceDueDate(invoice: ClientInvoice) {
  return invoice.dueDate ? formatPortalDate(invoice.dueDate) : "—";
}

export function ClientInvoiceList({
  invoices,
  emptyMessage = "No invoices to show right now.",
}: ClientInvoiceListProps) {
  if (invoices.length === 0) {
    return (
      <div className="text-muted-foreground bg-card rounded-xl border p-6 text-sm">
        {emptyMessage}
      </div>
    );
  }

  return (
    <>
      <ul
        aria-label="Invoices"
        className="grid min-w-0 gap-2.5 text-sm sm:hidden"
      >
        {invoices.map((invoice) => (
          <li
            key={invoice.id}
            className="bg-card hover:bg-muted/40 focus-within:bg-muted/40 relative isolate min-w-0 rounded-xl border px-3.5 py-2.5"
          >
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <InvoiceLink invoice={invoice} />
              </div>
              <InvoiceStatus status={invoice.status} />
              <ChevronRight
                aria-hidden="true"
                className="text-muted-foreground size-4 shrink-0"
              />
            </div>
            <dl className="mt-2.5 grid grid-cols-[1fr_auto] gap-x-2 gap-y-2 border-t pt-2.5 tabular-nums">
              <dt className="text-muted-foreground">Due</dt>
              <dd className="text-right">{invoiceDueDate(invoice)}</dd>
              <dt className="text-muted-foreground">Amount</dt>
              <dd className="text-right font-medium">
                {formatCents(invoice.amountCents, invoice.currency)}
              </dd>
              <dt className="text-muted-foreground self-center">PDF</dt>
              <dd className="text-right">
                <InvoiceDownload invoice={invoice} />
              </dd>
            </dl>
          </li>
        ))}
      </ul>
      <div className="bg-card relative hidden min-w-0 overflow-x-auto rounded-xl border sm:block">
        <table aria-label="Invoices" className="w-full text-sm">
          <thead className="bg-sidebar text-muted-foreground">
            <tr>
              <th
                scope="col"
                className="px-3 py-3 text-left font-medium lg:px-4"
              >
                Invoice
              </th>
              <th scope="col" className="px-2 py-3 text-left font-medium">
                Status
              </th>
              <th scope="col" className="px-2 py-3 text-left font-medium">
                Due
              </th>
              <th scope="col" className="px-2 py-3 text-right font-medium">
                Amount
              </th>
              <th scope="col" className="py-3 pr-2 pl-2 text-right font-medium">
                PDF
              </th>
              <th scope="col" className="w-6">
                <span className="sr-only">Open invoice</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {invoices.map((invoice) => (
              <tr
                key={invoice.id}
                className="hover:bg-muted/40 focus-within:bg-muted/40 relative isolate border-t"
              >
                <th
                  scope="row"
                  className="px-3 py-2 text-left whitespace-nowrap lg:px-4"
                >
                  <InvoiceLink invoice={invoice} />
                </th>
                <td className="px-2 py-2">
                  <InvoiceStatus status={invoice.status} />
                </td>
                <td className="text-muted-foreground px-2 py-2 whitespace-nowrap tabular-nums">
                  {invoiceDueDate(invoice)}
                </td>
                <td className="px-2 py-2 text-right font-medium whitespace-nowrap tabular-nums">
                  {formatCents(invoice.amountCents, invoice.currency)}
                </td>
                <td className="px-2 py-2 text-right whitespace-nowrap">
                  <InvoiceDownload invoice={invoice} />
                </td>
                <td className="pr-2">
                  <ChevronRight
                    aria-hidden="true"
                    className="text-muted-foreground size-4 shrink-0"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
