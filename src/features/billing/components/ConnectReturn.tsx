"use client";

import Link from "next/link";
import { AlertCircle, CheckCircle2, Clock, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { trpc } from "@/trpc/client";
import { getConnectReturnState } from "../lib/connect-return-state";

const messages = {
  expired: {
    heading: "Your Stripe setup link is no longer available",
    description:
      "Open a new link to continue setting up payments for this workspace.",
  },
  checking: {
    heading: "Checking Stripe setup",
    description:
      "We’re checking whether this workspace can accept payments and receive payouts.",
  },
  ready: {
    heading: "Stripe payments are ready",
    description: "Stripe has enabled payments and payouts for this workspace.",
  },
  pending: {
    heading: "Stripe setup is still pending",
    description:
      "Continue setup in Stripe or check again if you’ve already submitted your details.",
  },
  unconfirmed: {
    heading: "Stripe setup could not be confirmed",
    description:
      "Check the status again or open Stripe setup for this workspace.",
  },
};

export function ConnectReturn({ refresh = false }: { refresh?: boolean }) {
  const status = trpc.billing.getConnectStatus.useQuery(undefined, {
    enabled: !refresh,
    refetchOnMount: "always",
  });
  const createLink = trpc.billing.createConnectLink.useMutation({
    onSuccess: ({ url }) => window.location.assign(url),
    onError: () =>
      toast.error("Could not open Stripe setup. Please try again."),
  });

  const checking = !refresh && (status.isFetching || status.isPending);
  const account = status.isError ? undefined : status.data;
  const state = getConnectReturnState({ refresh, checking, account });
  const { heading, description } = messages[state];
  const ready = state === "ready";

  const iconTone =
    state === "ready"
      ? "bg-success-soft text-success"
      : state === "pending" || state === "expired"
        ? "bg-warning-soft text-warning"
        : state === "unconfirmed"
          ? "bg-danger-soft text-danger"
          : "bg-accent-blue-soft text-accent-blue";

  return (
    <section className="bg-card border-border max-w-xl space-y-5 rounded-xl border p-6 shadow-(--shadow-panel)">
      <div className="flex items-start gap-3.5" role="status">
        <span
          className={cn(
            "flex size-10 shrink-0 items-center justify-center rounded-lg",
            iconTone,
          )}
        >
          {state === "checking" ? (
            <Loader2 className="size-5 animate-spin" aria-hidden="true" />
          ) : state === "ready" ? (
            <CheckCircle2 className="size-5" aria-hidden="true" />
          ) : state === "pending" || state === "expired" ? (
            <Clock className="size-5" aria-hidden="true" />
          ) : (
            <AlertCircle className="size-5" aria-hidden="true" />
          )}
        </span>

        <div className="min-w-0 space-y-2">
          <h1 className="text-foreground text-xl font-semibold tracking-tight">
            {heading}
          </h1>
          <p className="text-muted-foreground text-sm leading-relaxed">
            {description}
          </p>
          {state === "pending" && account && (
            <div className="flex flex-wrap gap-2 pt-1">
              <Badge variant={account.chargesEnabled ? "success" : "warning"}>
                Payments {account.chargesEnabled ? "enabled" : "pending"}
              </Badge>
              <Badge variant={account.payoutsEnabled ? "success" : "warning"}>
                Payouts {account.payoutsEnabled ? "enabled" : "pending"}
              </Badge>
            </div>
          )}
        </div>
      </div>

      <div className="border-border flex flex-wrap gap-2 border-t pt-4">
        {(refresh || (!checking && !ready)) && (
          <Button
            onClick={() => createLink.mutate()}
            disabled={createLink.isPending}
            className="pointer-coarse:min-h-11"
          >
            {createLink.isPending ? "Opening Stripe…" : "Continue Stripe setup"}
          </Button>
        )}
        {!refresh && !ready && (
          <Button
            variant="outline"
            onClick={() => void status.refetch()}
            disabled={checking}
            className="pointer-coarse:min-h-11"
          >
            Check status again
          </Button>
        )}
        <Button
          variant={ready ? "default" : "ghost"}
          asChild
          className="pointer-coarse:min-h-11"
        >
          <Link href="/settings/billing">Back to billing</Link>
        </Button>
      </div>
    </section>
  );
}
