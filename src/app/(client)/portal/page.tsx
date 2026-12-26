import { Suspense } from "react";
import Link from "next/link";
import { TRPCError } from "@trpc/server";
import { redirect } from "next/navigation";
import { workspacePortalPath } from "@/lib/auth/portal-destination";
import { createTRPCContext } from "@/lib/trpc/init";
import { getServerCaller } from "@/lib/trpc/server";
import { ClientProjectCard } from "@/features/portal/components/ClientProjectCard";
import { ClientInvoiceList } from "@/features/portal/components/ClientInvoiceList";
import { ActivityFeed } from "@/features/portal/components/ActivityFeed";
import { sumByCurrency } from "@/features/portal/lib/currency";
import {
  NeedsAttentionSkeleton,
  PortalAttention,
} from "@/features/portal-hub/components/NeedsAttention";
import { PortalDashboardClient } from "./PortalDashboardClient";

export const metadata = { title: "Dashboard" };

export default async function PortalHomePage() {
  const caller = await getServerCaller();
  if (!caller) redirect("/login");

  const attention = caller.portalHub
    .attention()
    .catch(async (error: unknown) => {
      if (!(error instanceof TRPCError) || error.code !== "UNAUTHORIZED") {
        return null;
      }

      const ctx = await createTRPCContext();
      return {
        workspaceHref:
          ctx?.role === "client"
            ? workspacePortalPath(ctx.orgId, "/portal")
            : null,
      };
    });

  const [projects, openInvoices, allInvoices, recentActivity] =
    await Promise.all([
      caller.portal.activeProjects(),
      caller.portal.openInvoices(),
      caller.portal.allInvoices(),
      caller.portal.recentActivity(),
    ]);

  const overviewCards = {
    activeProjects: projects.filter(
      (p) => p.status !== "completed" && p.status !== "archived",
    ).length,
    pendingInvoices: openInvoices.length,
    completedMilestones: projects.reduce(
      (s, p) => s + p.milestones.filter((m) => m.completed).length,
      0,
    ),
    openTotals: sumByCurrency(openInvoices),
    paidTotals: sumByCurrency(
      allInvoices.filter((invoice) => invoice.status === "paid"),
    ),
  };

  return (
    <div className="space-y-8 [contain:inline-size]">
      <section>
        <h1 className="text-2xl font-semibold tracking-tight">Your Portal</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Review project progress, files, and billing in one place.
        </p>
        <Link
          href="/portal/timeline"
          className="text-foreground focus-visible:outline-ring mt-3 inline-block rounded-sm text-sm font-medium underline decoration-[color:var(--portal-accent,var(--primary))] underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          View milestone timeline
        </Link>
      </section>

      <Suspense fallback={<NeedsAttentionSkeleton />}>
        <PortalAttention data={attention} />
      </Suspense>

      <PortalDashboardClient cards={overviewCards} />

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Active Projects</h2>
        </div>
        {projects.length === 0 ? (
          <div className="text-muted-foreground bg-card rounded-xl border p-6 text-sm">
            No active projects yet.
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {projects.map((project) => (
              <ClientProjectCard key={project.id} project={project} />
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Open Invoices</h2>
          {openInvoices.length > 0 && (
            <Link
              href="/portal/invoices"
              className="text-primary text-sm font-medium"
            >
              View all
            </Link>
          )}
        </div>
        <ClientInvoiceList
          invoices={openInvoices}
          emptyMessage="No open invoices. You're all caught up."
        />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Recent Activity</h2>
        <ActivityFeed events={recentActivity} />
      </section>
    </div>
  );
}
