import { Suspense } from "react";
import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { formatPortalDate } from "@/features/portal/lib/calendar";
import {
  formatTaxRate,
  getInvoiceBreakdown,
} from "@/features/portal/lib/invoice-breakdown";
import { isPaymentReturn } from "@/features/portal/lib/payment-return";
import { ArrowLeft } from "lucide-react";
import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { getSessionContext } from "@/lib/auth/session";
import { InvoicePaidState } from "@/features/portal/invoice/InvoicePaidState";
import { PaymentPanel } from "@/features/portal/invoice/PaymentPanel";
import { InvoicePaymentSkeleton } from "@/features/portal/invoice/InvoicePaymentSkeleton";
import { getPortalInvoice } from "@/features/portal/server/invoice-data";
import { LifecycleRail } from "@/components/ui/lifecycle-rail";

export const dynamic = "force-dynamic";

// ── Helpers ───────────────────────────────────────────────────────────────────
function formatAmount(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency.toUpperCase(),
      minimumFractionDigits: 2,
    }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency.toUpperCase()}`;
  }
}

function getInvoiceBadge(status: string) {
  switch (status) {
    case "paid":
      return { variant: "success" as const, label: "Paid" };
    case "overdue":
      return { variant: "error" as const, label: "Overdue" };
    case "sent":
      return { variant: "warning" as const, label: "Sent" };
    default:
      return { variant: "outline" as const, label: status };
  }
}

// ── Inner page content (async server component) ───────────────────────────────
async function InvoicePageContent({
  invoiceId,
  payment,
  returnedIntent,
}: {
  invoiceId: string;
  payment?: string;
  returnedIntent?: string;
}) {
  const session = await getSessionContext();
  if (!session) redirect("/login");
  if (!z.uuid().safeParse(invoiceId).success) notFound();
  const result = await getPortalInvoice(session, invoiceId);
  if (!result) redirect("/login");
  const { invoice } = result;
  if (!invoice) notFound();
  const org = invoice.organization;

  const isPaid = invoice.status === "paid";
  const canPay =
    !isPaid &&
    !!org?.stripeOnboardingComplete &&
    (invoice.status === "sent" || invoice.status === "overdue");

  const rate = invoice.taxRateBasisPoints ?? 0;
  const { subtotal, tax, adjustment } = getInvoiceBreakdown(
    invoice.amountCents,
    rate,
    invoice.lineItems,
  );
  const badge = getInvoiceBadge(invoice.status);

  return (
    <div className="space-y-6">
      <Link
        href="/portal/invoices"
        className="portal-accent-text inline-flex items-center gap-1.5 text-sm font-medium"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Back to invoices
      </Link>

      {/* Page heading */}
      <header className="border-border flex flex-wrap items-start justify-between gap-4 border-b pb-5">
        <div>
          <h1 className="text-foreground text-2xl font-semibold tracking-tight tabular-nums">
            Invoice #{invoice.number}
          </h1>
          {org?.name && (
            <p className="text-muted-foreground mt-1 text-sm">
              From {org.name}
            </p>
          )}
        </div>

        <Badge dot variant={badge.variant} className="mt-1 capitalize">
          {badge.label}
        </Badge>
      </header>

      <LifecycleRail
        kind="invoice"
        status={invoice.status}
        className="bg-card shadow-(--shadow-panel)"
      />

      {/* Paid confirmation — full width */}
      {isPaid ? (
        <InvoicePaidState
          invoiceNumber={invoice.number}
          amountCents={invoice.amountCents}
          currency={invoice.currency}
          paidAt={invoice.paidAt}
        />
      ) : (
        /* Two-column layout: invoice details + payment panel */
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
          {/* ── Left: Invoice details (3/5) ── */}
          <div className="space-y-6 lg:col-span-3">
            <div className="border-border bg-card overflow-hidden rounded-xl border shadow-(--shadow-panel)">
              {/* Invoice meta */}
              <div className="border-border flex flex-col gap-1.5 border-b px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <div className="text-muted-foreground text-sm tabular-nums">
                  {invoice.dueDate && (
                    <>
                      Due{" "}
                      <span className="text-foreground font-medium">
                        {formatPortalDate(invoice.dueDate, "long")}
                      </span>
                    </>
                  )}
                </div>
                <div className="text-muted-foreground text-sm tabular-nums">
                  Issued{" "}
                  <span className="text-foreground font-medium">
                    {formatPortalDate(invoice.createdAt, "long")}
                  </span>
                </div>
              </div>

              {/* Line items table */}
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-border bg-muted/35 border-b text-left">
                      <th className="text-muted-foreground px-4 py-3 text-xs font-medium sm:px-6">
                        Description
                      </th>
                      <th className="text-muted-foreground px-2.5 py-3 text-right text-xs font-medium sm:px-4">
                        Qty
                      </th>
                      <th className="text-muted-foreground hidden px-4 py-3 text-right text-xs font-medium sm:table-cell">
                        Unit price
                      </th>
                      <th className="text-muted-foreground px-4 py-3 text-right text-xs font-medium sm:px-6">
                        Amount
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-border divide-y">
                    {(invoice.lineItems ?? []).map((item) => {
                      const qty = parseFloat(String(item.quantity));
                      const lineTotal = Math.round(qty * item.unitPriceCents);
                      return (
                        <tr key={item.id}>
                          <td className="text-foreground px-4 py-3.5 sm:px-6">
                            <div>{item.description}</div>
                            <div className="text-muted-foreground mt-0.5 text-xs tabular-nums sm:hidden">
                              {formatAmount(
                                item.unitPriceCents,
                                invoice.currency,
                              )}{" "}
                              each
                            </div>
                          </td>
                          <td className="text-muted-foreground px-2.5 py-3.5 text-right tabular-nums sm:px-4">
                            {qty % 1 === 0 ? qty.toFixed(0) : qty.toFixed(2)}
                          </td>
                          <td className="text-muted-foreground hidden px-4 py-3.5 text-right tabular-nums sm:table-cell">
                            {formatAmount(
                              item.unitPriceCents,
                              invoice.currency,
                            )}
                          </td>
                          <td className="text-foreground px-4 py-3.5 text-right font-medium tabular-nums sm:px-6">
                            {formatAmount(lineTotal, invoice.currency)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Totals section */}
              <div className="border-border space-y-2 border-t px-5 py-5 sm:px-6">
                <div className="text-muted-foreground flex justify-between text-sm">
                  <span>Subtotal</span>
                  <span className="tabular-nums">
                    {formatAmount(subtotal, invoice.currency)}
                  </span>
                </div>
                {rate > 0 && (
                  <div className="text-muted-foreground flex justify-between text-sm">
                    <span>Tax ({formatTaxRate(rate)})</span>
                    <span className="tabular-nums">
                      {formatAmount(tax, invoice.currency)}
                    </span>
                  </div>
                )}
                {adjustment !== 0 && (
                  <div className="text-muted-foreground flex justify-between text-sm">
                    <span>Adjustment</span>
                    <span className="tabular-nums">
                      {formatAmount(adjustment, invoice.currency)}
                    </span>
                  </div>
                )}
                <div className="border-border flex items-baseline justify-between border-t pt-3">
                  <span className="text-foreground text-sm font-semibold">
                    Total due
                  </span>
                  <span className="text-foreground text-2xl font-semibold tracking-tight tabular-nums">
                    {formatAmount(invoice.amountCents, invoice.currency)}
                  </span>
                </div>
              </div>

              {/* Notes */}
              {invoice.notes && (
                <div className="border-border bg-muted/20 border-t px-5 py-4 sm:px-6">
                  <p className="text-muted-foreground text-xs leading-relaxed">
                    {invoice.notes}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* ── Right: Payment panel (2/5) ── */}
          <div className="lg:col-span-2">
            <div className="border-border bg-card rounded-xl border p-5 shadow-(--shadow-panel) sm:p-6">
              {canPay ? (
                <PaymentPanel
                  invoiceId={invoice.id}
                  returnedFromPayment={isPaymentReturn(
                    payment,
                    returnedIntent,
                    invoice.stripePaymentIntentId,
                  )}
                />
              ) : (
                <div className="space-y-2 py-2 text-center">
                  <p className="text-foreground text-sm font-medium">
                    {invoice.status === "draft"
                      ? "This invoice has not been sent yet."
                      : "Online payment is not enabled for this invoice."}
                  </p>
                  <p className="text-muted-foreground text-xs">
                    Contact your agency to arrange payment.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Page export ───────────────────────────────────────────────────────────────
interface PageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function PortalInvoiceDetailPage({
  params,
  searchParams,
}: PageProps) {
  const { id } = await params;
  const { payment, payment_intent } = await searchParams;

  return (
    <Suspense fallback={<InvoicePaymentSkeleton />}>
      <InvoicePageContent
        invoiceId={id}
        payment={typeof payment === "string" ? payment : undefined}
        returnedIntent={
          typeof payment_intent === "string" ? payment_intent : undefined
        }
      />
    </Suspense>
  );
}
