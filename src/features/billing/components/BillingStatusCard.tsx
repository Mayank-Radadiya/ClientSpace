"use client";

import { useState } from "react";
import { CreditCard, ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { trpc } from "@/trpc/client";

interface BillingStatusCardProps {
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  accountId?: string;
}

export function BillingStatusCard({
  chargesEnabled,
  payoutsEnabled,
  accountId,
}: BillingStatusCardProps) {
  const [isLoading, setIsLoading] = useState(false);

  const createPortalLink = trpc.billing.createPortalLink.useMutation({
    onSuccess: ({ url }) => {
      window.open(url, "_blank", "noopener,noreferrer");
      setIsLoading(false);
    },
    onError: (err) => {
      console.error("[BillingStatusCard] createPortalLink error:", err.message);
      toast.error("Failed to open Stripe dashboard. Please try again.");
      setIsLoading(false);
    },
  });

  const isFullyActive = chargesEnabled && payoutsEnabled;

  return (
    <section className="border-border bg-card space-y-5 rounded-xl border p-6 shadow-(--shadow-panel)">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3.5">
          <span className="bg-accent-blue-soft text-accent-blue flex size-10 shrink-0 items-center justify-center rounded-lg">
            <CreditCard className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-foreground text-base font-semibold tracking-tight">
                Stripe Connect
              </h2>
              {isFullyActive && <Badge variant="success">Live</Badge>}
            </div>
            <p className="text-muted-foreground text-sm break-all">
              {accountId ? (
                <>
                  Account <span className="font-mono text-xs">{accountId}</span>
                </>
              ) : (
                "Your Stripe account is connected."
              )}
            </p>
          </div>
        </div>

        <Button
          id="manage-payouts-btn"
          type="button"
          variant="outline"
          onClick={() => {
            setIsLoading(true);
            createPortalLink.mutate();
          }}
          disabled={isLoading}
          className="shrink-0 pointer-coarse:min-h-11"
        >
          {isLoading ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <ExternalLink className="size-4" aria-hidden="true" />
          )}
          Manage payouts
        </Button>
      </div>

      {/* Status chips */}
      <div className="flex flex-wrap gap-2">
        <Badge variant={chargesEnabled ? "success" : "warning"}>
          {chargesEnabled ? "Payments active" : "Payments pending"}
        </Badge>
        <Badge variant={payoutsEnabled ? "success" : "warning"}>
          {payoutsEnabled ? "Payouts active" : "Payouts pending"}
        </Badge>
      </div>

      {/* Verification notice */}
      {!isFullyActive && (
        <div className="border-warning/30 bg-warning-soft text-warning rounded-lg border px-4 py-3 text-sm">
          Your Stripe account is still being verified. This usually takes 1–2
          business days. You can check your status in the Stripe dashboard.
        </div>
      )}
    </section>
  );
}
