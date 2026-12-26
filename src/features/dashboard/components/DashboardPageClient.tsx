// src/features/dashboard/components/DashboardPageClient.tsx
// Premium ClientSpace Dashboard — rebuilt with rich data, animations, and charts

"use client";

import { motion } from "motion/react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import {
  Wallet,
  BriefcaseBusiness,
  Users,
  ReceiptText,
  Plus,
  UserPlus,
  FileText,
  FolderOpen,
  CheckCircle2,
  Clock,
  ArrowUpRight,
  Activity,
} from "lucide-react";
import { trpc } from "@/trpc/client";
import { cn } from "@/lib/utils";
import { QueryError } from "@/components/global/QueryError";
import {
  analyticsStatsSchema,
  formatAggregateAxis,
  formatInvoiceAggregate,
  getRevenueSeriesState,
  invoiceAggregateNote,
  revenueSeriesSchema,
} from "@/lib/analytics-format";
import {
  getDashboardMetrics,
  summarizeRecentProjectStatuses,
} from "../lib/dashboard-metrics";
import { ProjectHealthSection } from "./ProjectHealthSection";
import Link from "next/link";

// ─── Animation Variants ───────────────────────────────────────────────────────

const container = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.08 } },
};

const item = {
  hidden: { opacity: 0, y: 16 },
  show: {
    opacity: 1,
    y: 0,
    transition: { type: "spring" as const, stiffness: 400, damping: 35 },
  },
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

function timeAgo(dateStr: string | Date): string {
  const date = new Date(dateStr);
  const secs = Math.floor((Date.now() - date.getTime()) / 1000);
  if (secs < 60) return "just now";
  if (secs < 3600) return `${Math.floor(secs / 60)}m ago`;
  if (secs < 86400) return `${Math.floor(secs / 3600)}h ago`;
  return `${Math.floor(secs / 86400)}d ago`;
}

function eventLabel(
  eventType: string,
  metadata: Record<string, unknown>,
): string {
  const map: Record<string, string> = {
    project_created: `Created project "${metadata.projectName ?? "Untitled"}"`,
    project_updated: `Updated project "${metadata.projectName ?? "Untitled"}"`,
    project_status_changed: `Project status → ${metadata.newStatus ?? "updated"}`,
    invoice_created: `New invoice for ${metadata.clientName ?? "client"}`,
    invoice_paid: `Invoice marked as paid`,
    invoice_sent: `Invoice sent to ${metadata.clientName ?? "client"}`,
    task_created: `Task added: "${metadata.taskName ?? "Untitled"}"`,
    task_completed: `Task completed: "${metadata.taskName ?? "Untitled"}"`,
    comment_added: `Comment posted on ${metadata.projectName ?? "project"}`,
    file_uploaded: `File uploaded: "${metadata.fileName ?? "file"}"`,
    client_created: `New client: "${metadata.clientName ?? "Untitled"}"`,
  };
  return map[eventType] ?? eventType.replace(/_/g, " ");
}

function eventIcon(eventType: string) {
  if (eventType.includes("invoice"))
    return {
      Icon: ReceiptText,
      color: "text-violet-500",
      bg: "bg-violet-500/10",
    };
  if (eventType.includes("project"))
    return { Icon: FolderOpen, color: "text-blue-500", bg: "bg-blue-500/10" };
  if (eventType.includes("task") && eventType.includes("complete"))
    return {
      Icon: CheckCircle2,
      color: "text-emerald-500",
      bg: "bg-emerald-500/10",
    };
  if (eventType.includes("task"))
    return { Icon: Clock, color: "text-amber-500", bg: "bg-amber-500/10" };
  if (eventType.includes("file"))
    return { Icon: FileText, color: "text-cyan-500", bg: "bg-cyan-500/10" };
  if (eventType.includes("client"))
    return { Icon: Users, color: "text-rose-500", bg: "bg-rose-500/10" };
  return { Icon: Activity, color: "text-neutral-400", bg: "bg-neutral-500/10" };
}

const STATUS_COLORS: Record<string, string> = {
  in_progress: "var(--primary)",
  not_started: "var(--muted-foreground)",
  review: "var(--success)",
  completed: "var(--success)",
  on_hold: "var(--warning)",
  archived: "var(--muted-foreground)",
};

const STATUS_LABEL: Record<string, string> = {
  in_progress: "In Progress",
  not_started: "Not Started",
  review: "In Review",
  completed: "Completed",
  on_hold: "On Hold",
  archived: "Archived",
};

// ─── Skeleton Components ──────────────────────────────────────────────────────

function KpiSkeleton() {
  return (
    <div className="animate-pulse rounded-2xl border border-neutral-100 bg-white p-6 dark:border-neutral-800 dark:bg-neutral-900">
      <div className="flex items-center justify-between">
        <div className="h-9 w-9 rounded-xl bg-neutral-200 dark:bg-neutral-800" />
      </div>
      <div className="mt-4 space-y-2">
        <div className="h-8 w-24 rounded bg-neutral-200 dark:bg-neutral-800" />
        <div className="h-3 w-32 rounded bg-neutral-100 dark:bg-neutral-800/60" />
      </div>
    </div>
  );
}

function ChartSkeleton({ height = "h-64" }: { height?: string }) {
  return (
    <div
      className={cn(
        "animate-pulse rounded-2xl border border-neutral-100 bg-white p-6 dark:border-neutral-800 dark:bg-neutral-900",
        height,
      )}
    >
      <div className="mb-4 h-5 w-40 rounded bg-neutral-200 dark:bg-neutral-800" />
      <div className="h-full rounded-lg bg-neutral-100 dark:bg-neutral-800/40" />
    </div>
  );
}

function ActivitySkeleton() {
  return (
    <div className="space-y-4">
      {[1, 2, 3, 4, 5].map((i) => (
        <div key={i} className="flex items-start gap-3">
          <div className="h-8 w-8 shrink-0 animate-pulse rounded-full bg-neutral-200 dark:bg-neutral-800" />
          <div className="flex-1 space-y-1.5">
            <div className="h-3.5 w-3/4 animate-pulse rounded bg-neutral-200 dark:bg-neutral-800" />
            <div className="h-3 w-1/3 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800/60" />
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── KPI Card ─────────────────────────────────────────────────────────────────

const metricIcons = {
  paid: Wallet,
  outstanding: ReceiptText,
  projects: BriefcaseBusiness,
  clients: Users,
};

interface KpiCardProps {
  label: string;
  value: string | number;
  sub: string;
  icon: React.ComponentType<{ className?: string }>;
  delay?: number;
}

function KpiCard({ label, value, sub, icon: Icon, delay = 0 }: KpiCardProps) {
  return (
    <motion.div
      variants={item}
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay }}
      className="group rounded-2xl border border-neutral-100 bg-white p-6 shadow-sm transition-shadow duration-200 hover:shadow-md dark:border-neutral-800 dark:bg-neutral-900"
    >
      <div className="flex items-center justify-between">
        <div className="bg-muted text-foreground flex h-10 w-10 items-center justify-center rounded-lg">
          <Icon className="h-5 w-5" />
        </div>
      </div>
      <div className="mt-4">
        <p className="text-foreground text-3xl font-bold tracking-tight tabular-nums">
          {value}
        </p>
        <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
          {label}
        </p>
        <p className="mt-0.5 text-xs text-neutral-400 dark:text-neutral-500">
          {sub}
        </p>
      </div>
    </motion.div>
  );
}

// ─── Revenue Tooltip ─────────────────────────────────────────────────────────

function RevenueTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ value: number }>;
  label?: string;
}) {
  if (!active || !payload?.[0]) return null;
  return (
    <div className="rounded-xl border border-neutral-100 bg-white px-3 py-2 text-xs shadow-lg dark:border-neutral-800 dark:bg-neutral-900">
      <p className="font-medium text-neutral-700 dark:text-neutral-300">
        {label}
      </p>
      <p className="mt-0.5 font-semibold tabular-nums">
        {formatInvoiceAggregate(payload[0].value)}
      </p>
    </div>
  );
}

// ─── Project Donut Tooltip ────────────────────────────────────────────────────

function DonutTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ name: string; value: number }>;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-neutral-100 bg-white px-3 py-2 text-xs shadow-lg dark:border-neutral-800 dark:bg-neutral-900">
      <p className="font-medium text-neutral-700 capitalize dark:text-neutral-300">
        {STATUS_LABEL[payload[0]?.name ?? ""] ?? payload[0]?.name}
      </p>
      <p className="font-semibold tabular-nums">
        {payload[0]?.value} {payload[0]?.value === 1 ? "project" : "projects"}
      </p>
    </div>
  );
}

// ─── Status Badge ─────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    in_progress:
      "bg-violet-100 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300",
    not_started:
      "bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400",
    review: "bg-cyan-100 text-cyan-700 dark:bg-cyan-950/50 dark:text-cyan-300",
    completed:
      "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300",
    on_hold:
      "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300",
    archived:
      "bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-500",
  };
  return (
    <span
      className={cn(
        "rounded-full px-2.5 py-0.5 text-xs font-medium",
        styles[status] ?? styles.not_started,
      )}
    >
      {STATUS_LABEL[status] ?? status}
    </span>
  );
}

// ─── Types ────────────────────────────────────────────────────────────────────

interface DashboardPageClientProps {
  userName: string;
}

// ─── Main Component ───────────────────────────────────────────────────────────

export function DashboardPageClient({ userName }: DashboardPageClientProps) {
  const statsQuery = trpc.analytics.getDashboardStats.useQuery();
  const revenueQuery = trpc.analytics.getRevenueChart.useQuery();
  const projectsQuery = trpc.dashboard.getRecentProjects.useQuery();
  const activityQuery = trpc.activity.getActivityLogs.useQuery(
    { limit: 8 },
    { staleTime: 30_000 },
  );

  const stats = analyticsStatsSchema.safeParse(statsQuery.data);
  const revenue = revenueSeriesSchema.safeParse(revenueQuery.data);
  const seriesState = revenue.success
    ? getRevenueSeriesState(revenue.data)
    : null;
  const recentProjects = projectsQuery.data;
  const donut = summarizeRecentProjectStatuses(recentProjects ?? []);
  const activities = activityQuery.data?.logs ?? [];
  const firstName = userName.split(" ")[0] ?? userName;

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <>
      {/* ── Header ──────────────────────────────────────────────────────── */}
      <motion.div
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between"
      >
        <div>
          <h1 className="font-brand text-foreground text-2xl font-bold tracking-tight md:text-3xl">
            Welcome back, {firstName} 👋
          </h1>
          <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
            Here&apos;s your business at a glance.
          </p>
        </div>
        <p className="text-xs text-neutral-400 dark:text-neutral-500">
          {new Date().toLocaleDateString("en-US", {
            weekday: "long",
            month: "long",
            day: "numeric",
          })}
        </p>
      </motion.div>

      {/* ── Section 1: KPI Cards ─────────────────────────────────────────── */}
      {statsQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <KpiSkeleton key={i} />
          ))}
        </div>
      ) : statsQuery.isError || !stats.success ? (
        <QueryError
          className="bg-card rounded-xl border p-4"
          message="Unable to load dashboard metrics."
          onRetry={() => void statsQuery.refetch()}
          isRetrying={statsQuery.isFetching}
        />
      ) : (
        <motion.div
          variants={container}
          initial="hidden"
          animate="show"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          {getDashboardMetrics(stats.data).map(({ key, ...metric }, index) => (
            <KpiCard
              key={key}
              {...metric}
              icon={metricIcons[key]}
              delay={index * 0.08}
            />
          ))}
        </motion.div>
      )}

      {/* ── Section 2: Quick Actions ─────────────────────────────────────── */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.35, duration: 0.4 }}
        className="flex flex-wrap items-center gap-3"
      >
        <Link
          href="/projects"
          className="border-primary/30 bg-primary/10 text-primary hover:bg-primary/20 dark:border-primary/20 dark:bg-primary/10 flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition-all duration-150 hover:shadow-sm"
        >
          <Plus className="h-4 w-4" />
          New Project
        </Link>
        <Link
          href="/clients"
          className="flex items-center gap-2 rounded-xl border border-neutral-200 bg-white px-4 py-2.5 text-sm font-semibold text-neutral-700 transition-all duration-150 hover:bg-neutral-50 hover:shadow-sm dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
        >
          <UserPlus className="h-4 w-4" />
          Add Client
        </Link>
        <Link
          href="/invoices"
          className="flex items-center gap-2 rounded-xl border border-neutral-200 bg-white px-4 py-2.5 text-sm font-semibold text-neutral-700 transition-all duration-150 hover:bg-neutral-50 hover:shadow-sm dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
        >
          <FileText className="h-4 w-4" />
          Create Invoice
        </Link>
      </motion.div>

      <ProjectHealthSection />

      {/* ── Section 3: Two-column charts ────────────────────────────────── */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.42, duration: 0.4 }}
        className="grid grid-cols-1 gap-6 lg:grid-cols-5"
      >
        {/* Revenue Area Chart — 3/5 width */}
        <div className="lg:col-span-3">
          {revenueQuery.isLoading ? (
            <ChartSkeleton height="h-72" />
          ) : (
            <div className="h-full rounded-2xl border border-neutral-100 bg-white p-6 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
              <h2 className="text-foreground text-base font-semibold">
                Paid invoice amounts (last 12 months)
              </h2>
              <p className="text-muted-foreground mt-1 mb-4 text-sm">
                {invoiceAggregateNote}
              </p>
              {revenueQuery.isError || !revenue.success ? (
                <QueryError
                  message="Unable to load monthly paid invoice amounts."
                  onRetry={() => void revenueQuery.refetch()}
                  isRetrying={revenueQuery.isFetching}
                />
              ) : seriesState === "empty" ? (
                <p className="text-muted-foreground text-sm">
                  No paid invoices recorded in the last 12 months.
                </p>
              ) : seriesState === "zero" ? (
                <p className="text-muted-foreground text-sm tabular-nums">
                  Paid invoice amounts total 0.00 for every recorded month.
                </p>
              ) : (
                <div>
                  <ResponsiveContainer width="100%" height={208}>
                    <AreaChart
                      data={revenue.data}
                      margin={{ top: 8, right: 4, left: 0, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient
                          id="csRevGrad"
                          x1="0"
                          y1="0"
                          x2="0"
                          y2="1"
                        >
                          <stop
                            offset="5%"
                            stopColor="var(--primary)"
                            stopOpacity={0.25}
                          />
                          <stop
                            offset="95%"
                            stopColor="var(--primary)"
                            stopOpacity={0}
                          />
                        </linearGradient>
                      </defs>
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="rgba(0,0,0,0.05)"
                        className="dark:stroke-white/5"
                      />
                      <XAxis
                        dataKey="month"
                        tickLine={false}
                        axisLine={false}
                        tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                        interval="preserveStartEnd"
                      />
                      <YAxis
                        tickLine={false}
                        axisLine={false}
                        tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                        tickFormatter={formatAggregateAxis}
                        width={48}
                      />
                      <Tooltip content={<RevenueTooltip />} />
                      <Area
                        type="monotone"
                        dataKey="amountCents"
                        stroke="var(--primary)"
                        strokeWidth={2.5}
                        fill="url(#csRevGrad)"
                        dot={false}
                        activeDot={{
                          r: 5,
                          fill: "var(--primary)",
                          strokeWidth: 0,
                        }}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Project Status Donut — 2/5 width */}
        <div className="lg:col-span-2">
          {projectsQuery.isLoading ? (
            <ChartSkeleton height="h-72" />
          ) : (
            <div className="h-full rounded-2xl border border-neutral-100 bg-white p-6 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-foreground text-base font-semibold">
                  Recent project status
                </h2>
                <Link
                  href="/projects"
                  className="hover:text-primary flex items-center gap-0.5 text-xs text-neutral-400"
                >
                  View all <ArrowUpRight className="h-3 w-3" />
                </Link>
              </div>
              {projectsQuery.isError || !recentProjects ? (
                <QueryError
                  message="Unable to load recent project status."
                  onRetry={() => void projectsQuery.refetch()}
                  isRetrying={projectsQuery.isFetching}
                />
              ) : donut.slices.length === 0 ? (
                <div className="flex h-52 items-center justify-center text-sm text-neutral-400">
                  No projects yet
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-muted-foreground text-center text-sm tabular-nums">
                    {donut.scopeLabel}
                  </p>
                  <div>
                    <ResponsiveContainer width="100%" height={176}>
                      <PieChart>
                        <Pie
                          data={donut.slices}
                          cx="50%"
                          cy="50%"
                          innerRadius={58}
                          outerRadius={80}
                          paddingAngle={3}
                          dataKey="value"
                        >
                          {donut.slices.map((entry) => (
                            <Cell
                              key={entry.name}
                              fill={
                                STATUS_COLORS[entry.name] ??
                                "var(--muted-foreground)"
                              }
                            />
                          ))}
                        </Pie>
                        <Tooltip content={<DonutTooltip />} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="flex flex-wrap justify-center gap-x-3 gap-y-1">
                    {donut.slices.map((entry) => (
                      <div
                        key={entry.name}
                        className="flex items-center gap-1.5"
                      >
                        <div
                          className="h-2.5 w-2.5 rounded-full"
                          style={{
                            background:
                              STATUS_COLORS[entry.name] ??
                              "var(--muted-foreground)",
                          }}
                        />
                        <span className="text-xs text-neutral-500 dark:text-neutral-400">
                          <span className="tabular-nums">{entry.value}</span>{" "}
                          {STATUS_LABEL[entry.name] ?? entry.name}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </motion.div>

      {/* ── Section 4+5: Activity Feed + Top Projects ────────────────────── */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.52, duration: 0.4 }}
        className="grid grid-cols-1 gap-6 lg:grid-cols-5"
      >
        {/* Recent Activity Feed — 2/5 width */}
        <div className="rounded-2xl border border-neutral-100 bg-white p-6 shadow-sm lg:col-span-2 dark:border-neutral-800 dark:bg-neutral-900">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-foreground text-base font-semibold">
              Recent Activity
            </h2>
            <span className="text-xs text-neutral-400 dark:text-neutral-500">
              Last 8 events
            </span>
          </div>
          {activityQuery.isLoading ? (
            <ActivitySkeleton />
          ) : activityQuery.isError || !activityQuery.data ? (
            <QueryError
              message="Unable to load recent activity."
              onRetry={() => void activityQuery.refetch()}
              isRetrying={activityQuery.isFetching}
            />
          ) : activities.length === 0 ? (
            <div className="flex h-40 items-center justify-center text-sm text-neutral-400">
              No recent activity
            </div>
          ) : (
            <div className="space-y-3">
              {activities.map(
                (act: {
                  id: string;
                  eventType: string;
                  metadata: Record<string, unknown>;
                  createdAt: Date;
                }) => {
                  const { Icon, color, bg } = eventIcon(act.eventType);
                  return (
                    <div key={act.id} className="flex items-start gap-3">
                      <div
                        className={cn(
                          "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
                          bg,
                        )}
                      >
                        <Icon className={cn("h-4 w-4", color)} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm text-neutral-700 dark:text-neutral-300">
                          {eventLabel(act.eventType, act.metadata ?? {})}
                        </p>
                        <p className="mt-0.5 text-xs text-neutral-400 dark:text-neutral-500">
                          {timeAgo(act.createdAt)}
                        </p>
                      </div>
                    </div>
                  );
                },
              )}
            </div>
          )}
        </div>

        {/* Top Projects Table — 3/5 width */}
        <div className="min-w-0 rounded-2xl border border-neutral-100 bg-white p-6 shadow-sm lg:col-span-3 dark:border-neutral-800 dark:bg-neutral-900">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-foreground text-base font-semibold">
              Recent Projects
            </h2>
            <Link
              href="/projects"
              className="text-primary flex items-center gap-0.5 text-xs font-medium hover:underline"
            >
              All projects <ArrowUpRight className="h-3 w-3" />
            </Link>
          </div>
          {projectsQuery.isLoading ? (
            <div className="space-y-3">
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="flex animate-pulse items-center gap-3">
                  <div className="h-4 flex-1 rounded bg-neutral-200 dark:bg-neutral-800" />
                  <div className="h-4 w-24 rounded bg-neutral-200 dark:bg-neutral-800" />
                  <div className="h-6 w-20 rounded-full bg-neutral-200 dark:bg-neutral-800" />
                </div>
              ))}
            </div>
          ) : projectsQuery.isError || !recentProjects ? (
            <QueryError
              message="Unable to load recent projects."
              onRetry={() => void projectsQuery.refetch()}
              isRetrying={projectsQuery.isFetching}
            />
          ) : recentProjects.length === 0 ? (
            <div className="flex h-40 items-center justify-center text-sm text-neutral-400">
              No projects yet
            </div>
          ) : (
            <div
              aria-label="Recent projects table"
              role="region"
              tabIndex={0}
              className="focus-visible:outline-ring overflow-x-auto"
            >
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-neutral-100 dark:border-neutral-800">
                    <th className="pb-3 text-left text-xs font-semibold tracking-wider text-neutral-400 uppercase">
                      Project
                    </th>
                    <th className="pb-3 text-left text-xs font-semibold tracking-wider text-neutral-400 uppercase">
                      Client
                    </th>
                    <th className="pb-3 text-right text-xs font-semibold tracking-wider text-neutral-400 uppercase">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-50 dark:divide-neutral-800/60">
                  {recentProjects.map(
                    (proj: {
                      id: string;
                      name: string;
                      clientName: string;
                      status: string;
                      priority?: string;
                    }) => (
                      <tr
                        key={proj.id}
                        className="group transition-colors duration-100 hover:bg-neutral-50/80 dark:hover:bg-neutral-800/30"
                      >
                        <td className="py-3 pr-4">
                          <div className="flex items-center gap-2">
                            <div
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{
                                background:
                                  STATUS_COLORS[proj.status] ??
                                  "var(--muted-foreground)",
                              }}
                            />
                            <span className="max-w-[160px] truncate font-medium text-neutral-800 dark:text-neutral-200">
                              {proj.name}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 pr-4">
                          <span className="max-w-[120px] truncate text-neutral-500 dark:text-neutral-400">
                            {proj.clientName}
                          </span>
                        </td>
                        <td className="py-3 text-right whitespace-nowrap">
                          <StatusBadge status={proj.status} />
                        </td>
                      </tr>
                    ),
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </motion.div>
    </>
  );
}
