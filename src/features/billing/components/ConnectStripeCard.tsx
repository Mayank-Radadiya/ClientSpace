"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CreditCard, ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { trpc } from "@/trpc/client";

export function ConnectStripeCard() {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);

  const createConnectLink = trpc.billing.createConnectLink.useMutation({
    onSuccess: ({ url }) => {
      router.push(url);
    },
    onError: (err) => {
      console.error(
        "[ConnectStripeCard] createConnectLink error:",
        err.message,
      );
      toast.error("Failed to start Stripe onboarding. Please try again.");
      setIsLoading(false);
    },
  });

  function handleConnect() {
    setIsLoading(true);
    createConnectLink.mutate();
  }

  return (
    <section className="border-border bg-card rounded-xl border p-6 shadow-(--shadow-panel)">
      <div className="flex flex-col items-start gap-5 lg:flex-row lg:items-center">
        <div className="bg-accent-blue-soft text-accent-blue flex size-11 shrink-0 items-center justify-center rounded-lg">
          <CreditCard className="size-5" aria-hidden="true" />
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <h2 className="text-foreground text-base font-semibold tracking-tight">
            Accept payments from clients
          </h2>
          <p className="text-muted-foreground text-sm leading-relaxed">
            Connect your Stripe account to let clients pay invoices directly.
            Funds land in your bank within 2 business days. Powered by{" "}
            <a
              href="https://stripe.com/connect"
              target="_blank"
              rel="noopener noreferrer"
              className="text-link underline-offset-4 hover:underline"
            >
              Stripe Connect
            </a>
            .
          </p>
        </div>

        <Button
          id="connect-stripe-btn"
          type="button"
          onClick={handleConnect}
          disabled={isLoading}
          className="shrink-0 pointer-coarse:min-h-11"
        >
          {isLoading ? (
            <>
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              Redirecting…
            </>
          ) : (
            <>
              Connect Stripe
              <ExternalLink className="size-4" aria-hidden="true" />
            </>
          )}
        </Button>
      </div>

      {/* Feature list */}
      <div className="border-border mt-6 grid grid-cols-1 gap-4 border-t pt-5 lg:grid-cols-3">
        {[
          { label: "Instant setup", desc: "No bank forms to fill manually" },
          {
            label: "Multiple payment methods",
            desc: "Card, Apple Pay, bank transfer",
          },
          {
            label: "Automatic reconciliation",
            desc: "Invoice status updates automatically",
          },
        ].map(({ label, desc }) => (
          <div key={label} className="space-y-0.5">
            <p className="text-foreground text-xs font-medium">{label}</p>
            <p className="text-muted-foreground text-xs">{desc}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
