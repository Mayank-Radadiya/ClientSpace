import { WorkspaceAccessDenied } from "@/app/(dashboard)/_components/WorkspaceAccessDenied";
import { canManageWorkspace } from "@/lib/auth/workspace-capabilities";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Skeleton } from "@/components/ui/skeleton";
import { getVerifiedConnectStatus } from "@/features/billing/server/connect-status";
import { createTRPCContext } from "@/lib/trpc/init";
import { ConnectStripeCard } from "@/features/billing/components/ConnectStripeCard";
import { BillingStatusCard } from "@/features/billing/components/BillingStatusCard";

export const metadata = {
  title: "Billing — Settings",
  description: "Manage your Stripe Connect account and payout settings.",
};

// ── Skeleton ──────────────────────────────────────────────────────────────────
function BillingPageSkeleton() {
  return (
    <div className="space-y-8" role="status">
      <div className="border-border space-y-2 border-b pb-5">
        <Skeleton className="h-7 w-44" />
        <Skeleton className="h-4 w-72" />
      </div>
      <div className="border-border bg-card space-y-5 rounded-xl border p-6">
        <div className="flex items-center gap-4">
          <Skeleton className="size-11 rounded-lg" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-4 w-64" />
          </div>
          <Skeleton className="h-9 w-36 rounded-md" />
        </div>
        <div className="border-border grid grid-cols-1 gap-3 border-t pt-5 sm:grid-cols-3">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      </div>
      <span className="sr-only">Loading billing settings</span>
    </div>
  );
}

// ── Inner async component (Suspense boundary wraps this) ──────────────────────
async function BillingContent() {
  const ctx = await createTRPCContext();
  if (!ctx) redirect("/login");

  if (!canManageWorkspace(ctx.role)) {
    return <WorkspaceAccessDenied action="manage billing" />;
  }

  // Fail closed without serializing stored IDs or provider errors into the page.
  const status = await getVerifiedConnectStatus(ctx).catch(() => null);

  return (
    <div className="space-y-8">
      <header className="border-border border-b pb-5">
        <h1 className="text-foreground text-2xl font-semibold tracking-tight">
          Billing &amp; payments
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Connect Stripe to accept invoice payments from your clients.
        </p>
      </header>

      {/* Main card */}
      {!status ? (
        <div
          role="status"
          className="border-border bg-card text-card-foreground space-y-2 rounded-xl border p-6 shadow-(--shadow-panel)"
        >
          <h2 className="text-foreground text-base font-semibold">
            Stripe status unavailable
          </h2>
          <p className="text-muted-foreground text-sm">
            Refresh this page to try again. If the problem continues, contact
            support.
          </p>
        </div>
      ) : status.connected ? (
        <BillingStatusCard
          chargesEnabled={status.chargesEnabled}
          payoutsEnabled={status.payoutsEnabled}
          accountId={status.accountId}
        />
      ) : (
        <ConnectStripeCard />
      )}

      {/* Additional info */}
      <section className="border-border bg-muted/30 rounded-xl border p-5 sm:p-6">
        <h3 className="text-foreground mb-3.5 text-sm font-semibold">
          How it works
        </h3>
        <ol className="space-y-2.5">
          {[
            "Connect your Stripe account in under 5 minutes.",
            'Clients see a "Pay now" button on their invoice.',
            "They pay by card, Apple Pay, Google Pay, or bank transfer.",
            "Funds arrive in your bank within 2 business days.",
            "Invoice status updates to Paid automatically.",
          ].map((step, i) => (
            <li
              key={i}
              className="text-muted-foreground flex items-start gap-3 text-sm"
            >
              <span className="bg-accent-blue-soft text-accent-blue mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums">
                {i + 1}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

// ── Page export ───────────────────────────────────────────────────────────────
export default function BillingPage() {
  return (
    <Suspense fallback={<BillingPageSkeleton />}>
      <BillingContent />
    </Suspense>
  );
}
