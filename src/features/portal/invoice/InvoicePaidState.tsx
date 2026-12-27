"use client";

import { CheckCircle2 } from "lucide-react";
import { format } from "date-fns";

interface InvoicePaidStateProps {
  invoiceNumber: number;
  amountCents: number;
  currency: string;
  paidAt: Date | string | null;
}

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

export function InvoicePaidState({
  invoiceNumber,
  amountCents,
  currency,
  paidAt,
}: InvoicePaidStateProps) {
  const paidDate = paidAt ? new Date(paidAt) : null;

  return (
    <section className="border-success/30 bg-card flex flex-col items-center justify-center gap-5 rounded-xl border px-6 py-10 text-center shadow-(--shadow-panel) sm:px-8 sm:py-12">
      <div className="bg-success-soft text-success flex size-14 items-center justify-center rounded-full">
        <CheckCircle2 className="size-7" aria-hidden="true" />
      </div>

      <div className="space-y-1.5">
        <h2 className="text-foreground text-xl font-semibold tracking-tight">
          Payment received
        </h2>
        <p className="text-muted-foreground text-sm tabular-nums">
          Invoice #{invoiceNumber} has been paid in full.
        </p>
      </div>

      <div className="border-border bg-muted/35 rounded-xl border px-6 py-4">
        <p className="text-foreground text-3xl font-semibold tracking-tight tabular-nums">
          {formatAmount(amountCents, currency)}
        </p>
        {paidDate && (
          <p className="text-muted-foreground mt-1 text-xs tabular-nums">
            Paid on {format(paidDate, "MMMM d, yyyy")}
          </p>
        )}
      </div>

      <p className="text-muted-foreground max-w-sm text-xs">
        A receipt has been sent to your email. Keep it for your records.
      </p>
    </section>
  );
}
