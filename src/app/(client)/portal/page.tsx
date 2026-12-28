import { isActiveProject } from "@/features/portal/lib/project-status";
import { ChevronRight } from "lucide-react";
import { Suspense } from "react";
import Link from "next/link";
import { TRPCError } from "@trpc/server";
import { redirect } from "next/navigation";
import { workspacePortalPath } from "@/lib/auth/portal-destination";
import { createTRPCContext } from "@/lib/trpc/init";
import { getServerCaller } from "@/trpc/server";
import { Button } from "@/components/ui/button";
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

  const today = new Date().toISOString().slice(0, 10);
  const overviewCards = {
    activeProjects: projects.filter((p) => isActiveProject(p.status)).length,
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
    <div className="min-w-0 space-y-7">
      <section className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Your portal</h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Review project progress, files, and billing in one place.
          </p>
        </div>
        <Button asChild className="pointer-coarse:min-h-11">
          <Link href="/portal/timeline">
            View milestone timeline
            <ChevronRight aria-hidden="true" />
          </Link>
        </Button>
      </section>

      <Suspense fallback={<NeedsAttentionSkeleton />}>
        <PortalAttention data={attention} />
      </Suspense>

      <PortalDashboardClient cards={overviewCards} />

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Projects</h2>
        </div>
        {projects.length === 0 ? (
          <div className="text-muted-foreground bg-card rounded-xl border p-6 text-sm">
            No projects yet.
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2 lg:[&>a:last-child:nth-child(odd)]:col-span-2">
            {projects.map((project) => (
              <ClientProjectCard
                key={project.id}
                project={project}
                today={today}
              />
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Open invoices</h2>
          {openInvoices.length > 0 && (
            <Link
              href="/portal/invoices"
              className="hover:bg-muted focus-visible:outline-ring inline-flex min-h-8 items-center gap-1 rounded-md px-2 text-sm font-medium focus-visible:outline-2 pointer-coarse:min-h-11"
            >
              View all
              <ChevronRight
                aria-hidden="true"
                className="text-muted-foreground size-4"
              />
            </Link>
          )}
        </div>
        <ClientInvoiceList
          invoices={openInvoices}
          emptyMessage="No open invoices. You're all caught up."
        />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Recent activity</h2>
        <ActivityFeed events={recentActivity} />
      </section>
    </div>
  );
}
