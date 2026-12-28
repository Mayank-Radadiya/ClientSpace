"use client";

// src/features/invoices/components/InvoiceDetailPageClient.tsx
// Client component for the invoice detail page — renders full invoice info with line items.

import { useTransition } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  FileDownIcon,
  CheckCircle,
  CopyPlus,
  Send,
  Loader2,
} from "lucide-react";
import { trpc, type RouterOutputs } from "@/trpc/client";
import { invalidateInvoiceQueries } from "../lib/invalidate-invoice-queries";
import { updateInvoiceStatus } from "../server/actions";
import { getInvoicePdfState } from "../lib/invoice-pdf-state";
import {
  formatCents,
  calculateTotals,
  lineTotalCents,
  type Currency,
} from "@/features/invoices/schemas";
import { LifecycleRail } from "@/components/ui/lifecycle-rail";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useInvoicePdfPolling } from "../hooks/useInvoicePdfPolling";
import { useDuplicateInvoice } from "../hooks/useDuplicateInvoice";

interface InvoiceDetailPageClientProps {
  canManage: boolean;
  invoiceId: string;
  invoice: RouterOutputs["invoices"]["byId"] | null;
}

const STATUS_BADGE_VARIANTS: Record<
  string,
  "secondary" | "warning" | "success" | "error"
> = {
  draft: "secondary",
  sent: "warning",
  paid: "success",
  overdue: "error",
};

const STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  sent: "Sent",
  paid: "Paid",
  overdue: "Overdue",
};

export function InvoiceDetailPageClient({
  canManage,
  invoiceId,
  invoice,
}: InvoiceDetailPageClientProps) {
  const router = useRouter();
  const utils = trpc.useUtils();
  const [isPending, startTransition] = useTransition();
  const { duplicate, pendingIds } = useDuplicateInvoice();
  const isDuplicatePending = pendingIds.has(invoiceId);
  const pdfState = getInvoicePdfState(invoice?.status, invoice?.pdfStatus);
  useInvoicePdfPolling(pdfState === "preparing", router.refresh);

  function handleStatusUpdate(status: "sent" | "paid") {
    if (isPending) return;

    startTransition(async () => {
      try {
        const result = await updateInvoiceStatus({ invoiceId, status });
        if (!result.success) {
          toast.error(result.error ?? "Could not update the invoice status.");
          return;
        }

        await invalidateInvoiceQueries(utils, invoiceId);
        router.refresh();
        toast.success(`Invoice marked as ${status}.`);
      } catch {
        toast.error("Could not update the invoice status. Please try again.");
      }
    });
  }

  if (!invoice) {
    return (
      <div className="mx-auto max-w-4xl p-6 pointer-coarse:[&_button]:min-h-11">
        <Card className="rounded-(--radius-panel)">
          <CardHeader className="px-4 sm:px-6">
            <CardTitle className="text-destructive">
              Invoice unavailable
            </CardTitle>
            <CardDescription>The invoice could not be loaded.</CardDescription>
          </CardHeader>
          <CardFooter>
            <Button variant="outline" onClick={router.refresh}>
              Retry
            </Button>
            <Button
              variant="ghost"
              onClick={() => router.push("/invoices")}
              className="ml-2"
            >
              Back to invoices
            </Button>
          </CardFooter>
        </Card>
      </div>
    );
  }

  const status = invoice.status;
  const statusBadgeVariant = STATUS_BADGE_VARIANTS[status] ?? "secondary";
  const currency = (invoice.currency ?? "USD") as Currency;
  const { lineItems, client } = invoice;
  const totals = calculateTotals(
    lineItems.map((li) => ({
      description: li.description,
      quantity: Number(li.quantity),
      unitPriceCents: li.unitPriceCents,
    })),
    invoice.taxRateBasisPoints ?? 0,
  );

  const canMarkSent = canManage && status === "draft";
  const canMarkPaid = canManage && (status === "sent" || status === "overdue");

  return (
    <div className="mx-auto w-full max-w-4xl min-w-0 space-y-4 sm:space-y-6 pointer-coarse:[&_button]:min-h-11">
      {/* Back link */}
      <Link
        href="/invoices"
        className="text-link inline-flex items-center gap-1.5 rounded-sm text-sm underline-offset-4 hover:underline pointer-coarse:min-h-11"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to invoices
      </Link>

      {/* Header card */}
      <Card className="rounded-(--radius-panel)">
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 px-4 sm:px-6">
          <div className="min-w-0">
            <h1 className="font-mono text-2xl font-semibold tracking-tight">
              INV-{invoice.number}
            </h1>
            <CardDescription className="mt-1 break-words">
              {client?.companyName ||
                client?.contactName ||
                client?.email ||
                "Unknown client"}
            </CardDescription>
          </div>
          <Badge variant={statusBadgeVariant} dot>
            {STATUS_LABELS[status] ?? status}
          </Badge>
        </CardHeader>
        <CardContent className="@container space-y-4 px-4 sm:px-6">
          <div className="border-border bg-background rounded-lg border p-3 sm:p-4">
            <LifecycleRail kind="invoice" status={status} />
          </div>
          <div className="border-border grid grid-cols-[minmax(0,5fr)_minmax(0,4fr)] gap-3 rounded-lg border p-3 tabular-nums sm:p-4 @min-[480px]:grid-cols-[minmax(9rem,1.25fr)_repeat(3,minmax(0,1fr))]">
            <div>
              <p className="text-muted-foreground text-xs font-medium">
                Amount
              </p>
              <p className="text-lg font-semibold whitespace-nowrap sm:text-xl">
                {formatCents(invoice.amountCents, currency)}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground text-xs font-medium">
                Due date
              </p>
              <p className="text-sm font-medium">
                {invoice.dueDate
                  ? new Date(invoice.dueDate).toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                      timeZone: "UTC",
                    })
                  : "—"}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground text-xs font-medium">
                Tax rate
              </p>
              <p className="text-sm font-medium">
                {((invoice.taxRateBasisPoints ?? 0) / 100).toFixed(2)}%
              </p>
            </div>
            <div>
              <p className="text-muted-foreground text-xs font-medium">
                Currency
              </p>
              <p className="text-sm font-medium">{currency}</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Line items table */}
      <Card className="rounded-(--radius-panel)">
        <CardHeader className="px-4 sm:px-6">
          <CardTitle className="text-base">Line items</CardTitle>
        </CardHeader>
        <CardContent className="px-4 sm:px-6">
          {lineItems.length === 0 ? (
            <p className="text-muted-foreground py-4 text-center text-sm">
              No line items on this invoice.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm" aria-label="Invoice line items">
                <thead>
                  <tr className="text-muted-foreground border-b text-left text-xs font-medium">
                    <th className="pr-2 pb-2 sm:pr-4">Description</th>
                    <th className="pr-2 pb-2 text-right sm:pr-4">Qty</th>
                    <th className="pr-2 pb-2 text-right sm:pr-4">Unit price</th>
                    <th className="pb-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {lineItems.map((item) => {
                    const lineTotal = lineTotalCents(
                      Number(item.quantity),
                      item.unitPriceCents,
                    );
                    return (
                      <tr
                        key={item.id}
                        className="border-border border-b last:border-0"
                      >
                        <td className="min-w-20 py-3 pr-2 break-words">
                          {item.description}
                        </td>
                        <td className="py-3 pr-2 text-right whitespace-nowrap tabular-nums sm:pr-4">
                          {item.quantity}
                        </td>
                        <td className="py-3 pr-2 text-right whitespace-nowrap tabular-nums sm:pr-4">
                          {formatCents(item.unitPriceCents, currency)}
                        </td>
                        <td className="py-3 text-right font-medium whitespace-nowrap tabular-nums">
                          {formatCents(lineTotal, currency)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t font-medium">
                    <td colSpan={3} className="py-2 pr-4 text-right text-sm">
                      Subtotal
                    </td>
                    <td className="py-2 text-right whitespace-nowrap tabular-nums">
                      {formatCents(totals.subtotal, currency)}
                    </td>
                  </tr>
                  {totals.tax > 0 && (
                    <tr>
                      <td colSpan={3} className="py-1 pr-4 text-right text-sm">
                        Tax (
                        {((invoice.taxRateBasisPoints ?? 0) / 100).toFixed(2)}%)
                      </td>
                      <td className="py-1 text-right whitespace-nowrap tabular-nums">
                        {formatCents(totals.tax, currency)}
                      </td>
                    </tr>
                  )}
                  {invoice.amountCents !== totals.total && (
                    <tr>
                      <td colSpan={3} className="py-1 pr-4 text-right text-sm">
                        Recorded adjustment
                      </td>
                      <td className="text-right whitespace-nowrap tabular-nums">
                        {formatCents(
                          invoice.amountCents - totals.total,
                          currency,
                        )}
                      </td>
                    </tr>
                  )}
                  <tr className="text-lg font-semibold">
                    <td colSpan={3} className="py-3 pr-2 text-right sm:pr-4">
                      Total
                    </td>
                    <td className="py-3 text-right whitespace-nowrap tabular-nums">
                      {formatCents(invoice.amountCents, currency)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Notes */}
      {invoice.notes && (
        <Card className="rounded-(--radius-panel)">
          <CardHeader className="px-4 sm:px-6">
            <CardTitle className="text-base">Notes</CardTitle>
          </CardHeader>
          <CardContent className="px-4 sm:px-6">
            <p className="text-muted-foreground text-sm break-words whitespace-pre-wrap">
              {invoice.notes}
            </p>
          </CardContent>
        </Card>
      )}

      {(pdfState !== "hidden" || canManage) && (
        <Card className="rounded-(--radius-panel)">
          <CardHeader className="px-4 sm:px-6">
            <CardTitle className="text-base">Actions</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2 px-4 sm:px-6">
            {canMarkSent && (
              <Button
                onClick={() => handleStatusUpdate("sent")}
                disabled={isPending}
              >
                {isPending ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" />
                ) : (
                  <Send className="mr-2 h-4 w-4" />
                )}
                Mark as sent
              </Button>
            )}
            {canMarkPaid && (
              <Button
                onClick={() => handleStatusUpdate("paid")}
                disabled={isPending}
              >
                {isPending ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none" />
                ) : (
                  <CheckCircle className="mr-2 h-4 w-4" />
                )}
                Mark as paid
              </Button>
            )}
            {canManage && (
              <Button
                type="button"
                variant="outline"
                className="border-control"
                onClick={() => void duplicate(invoiceId)}
                disabled={isDuplicatePending}
              >
                <CopyPlus aria-hidden="true" />
                {isDuplicatePending ? "Duplicating…" : "Duplicate invoice"}
              </Button>
            )}
            {pdfState === "ready" && (
              <Button
                variant="outline"
                className="border-control"
                onClick={() =>
                  window.open(
                    `/api/invoices/${invoice.id}/pdf`,
                    "_blank",
                    "noopener,noreferrer",
                  )
                }
              >
                <FileDownIcon className="mr-2 h-4 w-4" />
                Download PDF
              </Button>
            )}
            {pdfState === "preparing" && (
              <p
                role="status"
                className="border-border bg-muted/40 text-muted-foreground flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-sm"
              >
                <Loader2
                  aria-hidden
                  className="h-4 w-4 animate-spin motion-reduce:animate-none"
                />
                Preparing PDF…
              </p>
            )}
            {pdfState === "failed" && (
              <p
                role="status"
                className="border-border bg-danger-soft text-danger w-full rounded-lg border px-3 py-2 text-sm"
              >
                PDF generation failed.
              </p>
            )}
            {pdfState === "unavailable" && (
              <p
                role="status"
                className="border-border bg-muted/40 text-muted-foreground w-full rounded-lg border px-3 py-2 text-sm"
              >
                PDF is unavailable.
              </p>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
