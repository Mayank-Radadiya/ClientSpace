"use client";

import Link from "next/link";
import {
  BriefcaseBusiness,
  FileText,
  Plus,
  ReceiptText,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { QueryError } from "@/components/global/QueryError";
import { analyticsStatsSchema } from "@/lib/analytics-format";
import { trpc } from "@/trpc/client";
import { getDashboardMetrics } from "../lib/dashboard-metrics";
import { DashboardActivity } from "./DashboardActivity";
import { DashboardProjects, ProjectStatusBreakdown } from "./DashboardProjects";
import { DashboardRevenue } from "./DashboardRevenue";
import {
  DashboardMetricSkeleton,
  dashboardGrid,
  dashboardMetricGrid,
} from "./DashboardSkeleton";
import { ProjectHealthSection } from "./ProjectHealthSection";

const metricIcons = {
  paid: Wallet,
  outstanding: ReceiptText,
  projects: BriefcaseBusiness,
  clients: Users,
};

export function DashboardPageClient({ userName }: { userName: string }) {
  const statsQuery = trpc.analytics.getDashboardStats.useQuery();
  const projectsQuery = trpc.dashboard.getRecentProjects.useQuery();
  const stats = analyticsStatsSchema.safeParse(statsQuery.data);
  const firstName = userName.split(" ")[0];
  const hasStats = stats.success && !statsQuery.isError;
  const metrics = hasStats ? getDashboardMetrics(stats.data) : [];
  const isEmpty =
    hasStats &&
    projectsQuery.data?.length === 0 &&
    metrics.every(({ value }) => value === 0 || value === "0.00");

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight wrap-anywhere">
            {firstName && !firstName.includes("@")
              ? `Welcome back, ${firstName}`
              : "Welcome back"}
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Projects, billing and activity for this workspace.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/clients"
            className={cn(
              buttonVariants({ variant: "outline" }),
              "pointer-coarse:min-h-11",
            )}
          >
            <UserPlus aria-hidden="true" /> Add client
          </Link>
          {!isEmpty && (
            <Link
              href="/invoices"
              className={cn(
                buttonVariants({ variant: "outline" }),
                "pointer-coarse:min-h-11",
              )}
            >
              <FileText aria-hidden="true" /> Create invoice
            </Link>
          )}
          <Link
            href="/projects"
            className={cn(buttonVariants(), "pointer-coarse:min-h-11")}
          >
            <Plus aria-hidden="true" /> New project
          </Link>
        </div>
      </header>

      {statsQuery.isLoading ? (
        <DashboardMetricSkeleton />
      ) : !hasStats ? (
        <QueryError
          className="bg-card rounded-xl border p-4"
          message="Unable to load dashboard metrics."
          onRetry={() => void statsQuery.refetch()}
          isRetrying={statsQuery.isFetching}
        />
      ) : (
        <dl className={dashboardMetricGrid}>
          {metrics.map(({ key, label, value, sub }) => {
            const Icon = metricIcons[key];
            return (
              <Card key={key} className="min-w-0 gap-3 p-3 sm:p-4">
                <dt className="text-muted-foreground flex items-start justify-between gap-2 text-xs font-medium sm:text-sm">
                  <span className="pt-1 wrap-anywhere">{label}</span>
                  <span className="bg-muted/50 text-muted-foreground grid size-7 shrink-0 place-items-center rounded-lg border sm:size-8">
                    <Icon aria-hidden="true" className="size-4" />
                  </span>
                </dt>
                <dd className="mt-auto">
                  <p className="text-xl font-semibold tracking-tight wrap-anywhere tabular-nums sm:text-2xl">
                    {value}
                  </p>
                  <p className="text-muted-foreground mt-0.5 text-xs wrap-anywhere">
                    {sub}
                  </p>
                </dd>
              </Card>
            );
          })}
        </dl>
      )}

      <div className={dashboardGrid}>
        <DashboardRevenue />
        <ProjectStatusBreakdown query={projectsQuery} />
      </div>

      <div className={cn(dashboardGrid, "items-start")}>
        <DashboardProjects query={projectsQuery} />
        <div className="grid min-w-0 gap-4">
          <ProjectHealthSection />
          <DashboardActivity />
        </div>
      </div>
    </>
  );
}
