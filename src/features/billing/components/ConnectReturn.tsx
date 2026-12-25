"use client";

import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc/client";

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
  const account = status.isError || checking ? undefined : status.data;
  const ready =
    account?.connected && account.chargesEnabled && account.payoutsEnabled;

  let heading = "Checking Stripe setup";
  let message =
    "We’re checking whether this workspace can accept payments and receive payouts.";
  if (refresh) {
    heading = "Your Stripe setup link is no longer available";
    message =
      "Open a new link to continue setting up payments for this workspace.";
  } else if (!checking && ready) {
    heading = "Stripe payments are ready";
    message = "Stripe has enabled payments and payouts for this workspace.";
  } else if (!checking && account?.connected) {
    heading = "Stripe setup is still pending";
    message =
      "Continue setup in Stripe or check again if you’ve already submitted your details.";
  } else if (!checking) {
    heading = "Stripe setup could not be confirmed";
    message = "Check the status again or open Stripe setup for this workspace.";
  }

  return (
    <section className="bg-card border-border max-w-xl space-y-5 rounded-xl border p-5 sm:p-6">
      <div className="space-y-2" role="status">
        <h1 className="text-xl font-semibold">{heading}</h1>
        <p className="text-muted-foreground text-sm">{message}</p>
        {!refresh && account?.connected && !ready && (
          <ul className="text-muted-foreground space-y-1 text-sm">
            <li>Payments {account.chargesEnabled ? "enabled" : "pending"}</li>
            <li>Payouts {account.payoutsEnabled ? "enabled" : "pending"}</li>
          </ul>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {(refresh || (!checking && !ready)) && (
          <Button
            onClick={() => createLink.mutate()}
            disabled={createLink.isPending}
          >
            {createLink.isPending ? "Opening Stripe…" : "Continue Stripe setup"}
          </Button>
        )}
        {!refresh && !ready && (
          <Button
            variant="outline"
            onClick={() => void status.refetch()}
            disabled={checking}
          >
            Check status again
          </Button>
        )}
        <Button variant={ready ? "default" : "ghost"} asChild>
          <Link href="/settings/billing">Back to billing</Link>
        </Button>
      </div>
    </section>
  );
}
