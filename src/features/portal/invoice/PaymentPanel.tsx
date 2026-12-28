"use client";

import { useState } from "react";
import { usePaymentSettlement } from "./usePaymentSettlement";
import { Check, Loader2, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { trpc } from "@/trpc/client";
import { PaymentForm } from "@/features/portal/invoice/PaymentForm";

interface PaymentPanelProps {
  invoiceId: string;
  returnedFromPayment: boolean;
}

export function PaymentPanel({
  invoiceId,
  returnedFromPayment,
}: PaymentPanelProps) {
  const [paymentData, setPaymentData] = useState<{
    clientSecret: string;
    publishableKey: string;
    amount: number;
    currency: string;
  } | null>(null);
  const [tracking, setTracking] = useState(returnedFromPayment);
  const settlement = usePaymentSettlement(invoiceId, tracking);

  const createIntent = trpc.portal.createPaymentIntent.useMutation({
    onSuccess: (data) => {
      setTracking(false);
      setPaymentData(data);
    },
    onError: (error) => {
      if (error.data?.code === "CONFLICT") {
        settlement.retry();
        setTracking(true);
      }
    },
  });

  if (tracking && settlement.state !== "failed") {
    const message = {
      checking: "Checking payment status…",
      paid: "Payment confirmed",
      unavailable: "Could not verify the payment status.",
      waiting: "Payment confirmation is still pending.",
    }[settlement.state];
    return (
      <div className="space-y-3 text-center">
        <p
          role="status"
          className="flex items-center justify-center gap-2 text-sm font-semibold"
        >
          {settlement.state === "checking" && (
            <Loader2
              className="size-4 motion-safe:animate-spin"
              aria-hidden="true"
            />
          )}
          {settlement.state === "paid" && (
            <Check className="text-success size-4" aria-hidden="true" />
          )}
          {message}
        </p>
        {settlement.state !== "checking" && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={settlement.retry}
          >
            Check payment status
          </Button>
        )}
      </div>
    );
  }

  if (paymentData && !tracking) {
    return (
      <div className="space-y-4">
        <h2 className="text-foreground text-sm font-semibold">Pay now</h2>
        <PaymentForm
          clientSecret={paymentData.clientSecret}
          publishableKey={paymentData.publishableKey}
          invoiceId={invoiceId}
          amount={paymentData.amount}
          currency={paymentData.currency}
          onSettling={() => {
            settlement.retry();
            setTracking(true);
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
      {tracking && (
        <p role="alert" className="text-danger text-xs">
          Payment did not complete. You can try again.
        </p>
      )}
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
