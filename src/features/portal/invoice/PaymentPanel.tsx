"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { trpc } from "@/trpc/client";
import { PaymentForm } from "@/features/portal/invoice/PaymentForm";

interface PaymentPanelProps {
  invoiceId: string;
  amountCents: number;
  currency: string;
}

export function PaymentPanel({ invoiceId }: PaymentPanelProps) {
  const router = useRouter();
  const [paymentData, setPaymentData] = useState<{
    clientSecret: string;
    publishableKey: string;
    amount: number;
    currency: string;
  } | null>(null);
  const [isPaid, setIsPaid] = useState(false);

  const createIntent = trpc.portal.createPaymentIntent.useMutation({
    onSuccess: (data) => setPaymentData(data),
    onError: (err) => {
      console.error("[PaymentPanel] createPaymentIntent error:", err.message);
    },
  });

  if (isPaid) {
    return (
      <div
        role="status"
        className="border-success/35 bg-success-soft flex flex-col items-center gap-3 rounded-xl border p-6 text-center"
      >
        <div className="bg-success/15 text-success flex size-10 items-center justify-center rounded-full">
          <Check className="size-5" aria-hidden="true" />
        </div>
        <p className="text-success text-sm font-semibold">Payment complete</p>
        <p className="text-muted-foreground text-xs">
          Refreshing invoice status…
        </p>
      </div>
    );
  }

  if (paymentData) {
    return (
      <div className="space-y-4">
        <h2 className="text-foreground text-sm font-semibold">Pay now</h2>
        <PaymentForm
          clientSecret={paymentData.clientSecret}
          publishableKey={paymentData.publishableKey}
          invoiceId={invoiceId}
          amount={paymentData.amount}
          currency={paymentData.currency}
          onSuccess={() => {
            setIsPaid(true);
            setTimeout(() => router.refresh(), 2000);
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h2 className="text-foreground text-sm font-semibold">Pay now</h2>
        <p className="text-muted-foreground text-xs">
          Pay securely online using card, Apple Pay, or Google Pay.
        </p>
      </div>
      <Button
        id="initiate-payment-btn"
        type="button"
        size="lg"
        onClick={() => createIntent.mutate({ invoiceId })}
        disabled={createIntent.isPending}
        className="w-full pointer-coarse:min-h-11"
      >
        {createIntent.isPending ? (
          <>
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            Loading…
          </>
        ) : (
          "Pay invoice"
        )}
      </Button>
      {createIntent.isError && (
        <p role="alert" className="text-danger text-center text-xs">
          {createIntent.error.message ??
            "Failed to load payment form. Please try again."}
        </p>
      )}
      <p className="text-muted-foreground flex items-center justify-center gap-1.5 text-center text-xs">
        <Lock className="size-3.5 shrink-0" aria-hidden="true" />
        Secured by Stripe
      </p>
    </div>
  );
}
