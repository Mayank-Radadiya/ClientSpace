"use client";

import { useState, useCallback, useMemo } from "react";
import { useTheme } from "next-themes";
import { loadStripe } from "@stripe/stripe-js";
import {
  Elements,
  PaymentElement,
  useStripe,
  useElements,
} from "@stripe/react-stripe-js";
import { AlertCircle, Loader2, Lock } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

// ── Types ─────────────────────────────────────────────────────────────────────
interface PaymentFormProps {
  clientSecret: string;
  publishableKey: string;
  invoiceId: string;
  amount: number;
  currency: string;
  onSuccess: () => void;
}

// ── Amount formatter ──────────────────────────────────────────────────────────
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

// ── Inner form component (must be inside <Elements> provider) ─────────────────
function CheckoutForm({
  invoiceId,
  amount,
  currency,
  onSuccess,
}: {
  invoiceId: string;
  amount: number;
  currency: string;
  onSuccess: () => void;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";

  const handleSubmit = useCallback(
    async (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();

      if (!stripe || !elements) return;

      setIsProcessing(true);
      setErrorMessage(null);

      const { error } = await stripe.confirmPayment({
        elements,
        confirmParams: {
          return_url: `${appUrl}/portal/invoices/${invoiceId}?payment=success`,
        },
        redirect: "if_required",
      });

      if (error) {
        const message =
          error.type === "card_error" || error.type === "validation_error"
            ? (error.message ??
              "Your payment could not be processed. Please check your card details.")
            : "An unexpected error occurred. Please try again.";

        setErrorMessage(message);
        setIsProcessing(false);
      } else {
        toast.success("Payment successful! Your invoice is being updated.");
        onSuccess();
      }
    },
    [stripe, elements, invoiceId, appUrl, onSuccess],
  );

  return (
    <form onSubmit={handleSubmit} className="space-y-5" id="payment-form">
      <PaymentElement
        id="payment-element"
        options={{
          layout: "tabs",
        }}
      />

      {errorMessage && (
        <div
          role="alert"
          aria-live="assertive"
          className="border-danger/35 bg-danger-soft text-danger flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-sm"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      <Button
        type="submit"
        id="pay-now-btn"
        size="lg"
        disabled={!stripe || isProcessing}
        className="w-full tabular-nums pointer-coarse:min-h-11"
      >
        {isProcessing ? (
          <>
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            Processing…
          </>
        ) : (
          `Pay ${formatAmount(amount, currency)}`
        )}
      </Button>

      <p className="text-muted-foreground flex items-center justify-center gap-1.5 text-center text-xs">
        <Lock className="size-3.5 shrink-0" aria-hidden="true" />
        Secured by Stripe. We never store your card details.
      </p>
    </form>
  );
}

// ── Public export — Elements provider wrapper ─────────────────────────────────
export function PaymentForm({
  clientSecret,
  publishableKey,
  invoiceId,
  amount,
  currency,
  onSuccess,
}: PaymentFormProps) {
  const { resolvedTheme } = useTheme();
  const stripePromise = useMemo(
    () => loadStripe(publishableKey),
    [publishableKey],
  );

  const appearance = useMemo(
    () => ({
      theme: (resolvedTheme === "dark" ? "night" : "stripe") as
        | "night"
        | "stripe",
      variables: {
        fontFamily: "inherit",
        borderRadius: "8px",
        spacingUnit: "4px",
      },
    }),
    [resolvedTheme],
  );

  return (
    <Elements
      stripe={stripePromise}
      options={{
        clientSecret,
        appearance,
      }}
    >
      <CheckoutForm
        invoiceId={invoiceId}
        amount={amount}
        currency={currency}
        onSuccess={onSuccess}
      />
    </Elements>
  );
}
