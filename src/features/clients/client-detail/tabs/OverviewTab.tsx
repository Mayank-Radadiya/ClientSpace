"use client";

import { formatRelative } from "../../utils/formatters";
import {
  formatCurrencyAmount,
  formatCurrencyTotals,
  type CurrencyAmount,
} from "@/lib/analytics-format";
import { ClientQueryError } from "../../components/ClientQueryError";
import { cn } from "@/lib/utils";
import { FolderOpen, Receipt, Activity, type LucideIcon } from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────

type Project = {
  id: string;
  name: string;
  status: string;
  updatedAt: Date | null;
};

type Invoice = {
  id: string;
  number: number;
  amountCents: number;
  currency: string;
  status: string;
  dueDate: Date | string | null;
};

type Activity = {
  id: string;
  eventType: string;
  metadata: Record<string, unknown>;
  createdAt: Date;
};

type Tab = "overview" | "work" | "billing" | "intelligence";

type PreviewQuery<T> = {
  data?: T[] | null;
  isLoading: boolean;
  isError: boolean;
  isFetching: boolean;
  refetch: () => unknown;
};

type OverviewTabProps = {
  client: {
    id: string;
    companyName: string | null;
    contactName: string | null;
    email: string;
    displayStatus: string;
    activeProjectCount: number;
    outstandingByCurrency: CurrencyAmount[];
    revenueByCurrency: CurrencyAmount[];
    lastActivityAt: string | null;
    invitedAt: string | null;
    pendingInvite: boolean;
  };
  projectsQuery: PreviewQuery<Project>;
  invoicesQuery: PreviewQuery<Invoice>;
  activityQuery: PreviewQuery<Activity>;
  /** Switch the parent to a different tab programmatically. */
  onTabSwitch?: (tab: Tab) => void;
};

// ─── Status color maps ────────────────────────────────────────────────────────

const PROJ_STATUS_PILL: Record<string, string> = {
  not_started: "bg-muted text-muted-foreground",
  in_progress: "bg-muted text-info",
  review: "bg-warning-soft text-warning",
  completed: "bg-success-soft text-success",
  on_hold: "bg-muted text-info",
  archived: "bg-muted text-muted-foreground",
};

const INV_STATUS_PILL: Record<string, string> = {
  draft: "bg-muted text-muted-foreground",
  sent: "bg-warning-soft text-warning",
  paid: "bg-success-soft text-success",
  overdue: "bg-danger-soft text-danger",
  cancelled: "bg-muted text-muted-foreground",
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatActivityLabel(
  eventType: string,
  metadata: Record<string, unknown>,
): string {
  if (eventType === "project_created")
    return `Project created: ${metadata.projectName ?? ""}`;
  if (eventType === "invoice_created")
    return `Invoice created: ${metadata.invoiceNumber ?? ""}`;
  if (eventType === "invoice_paid") return `Invoice paid`;
  if (eventType === "comment_added") return `Comment added`;
  if (eventType === "file_uploaded")
    return `File uploaded: ${metadata.fileName ?? ""}`;
  return eventType.replace(/_/g, " ");
}

// ─── Section Header ───────────────────────────────────────────────────────────

function SectionHeader({
  title,
  icon: Icon,
  action,
}: {
  title: string;
  icon: LucideIcon;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <div className="mb-4 flex items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        <Icon className="text-muted-foreground size-4" aria-hidden="true" />
        <h3 className="text-foreground text-sm font-semibold">{title}</h3>
      </div>
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          className="text-link hover:text-link/80 transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background cursor-pointer rounded-md px-1.5 py-0.5 text-xs font-medium focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none pointer-coarse:min-h-11"
        >
          {action.label}
        </button>
      )}
    </div>
  );
}

// ─── Component ────────────────────────────────────────────────────────────────

export function OverviewTab({
  client,
  projectsQuery,
  invoicesQuery,
  activityQuery,
  onTabSwitch,
}: OverviewTabProps) {
  const recentProjects = (projectsQuery.data ?? []).slice(0, 4);
  const recentInvoices = (invoicesQuery.data ?? []).slice(0, 4);
  const recentActivity = (activityQuery.data ?? []).slice(0, 5);

  return (
    <div className="space-y-6">
      {/* Client details grid */}
      <div className="border-border bg-card rounded-(--radius-panel) border p-5 shadow-(--shadow-panel)">
        <h3 className="text-foreground mb-4 text-sm font-semibold">
          Client details
        </h3>
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          {[
            { label: "Email", value: client.email },
            {
              label: "Invited",
              value: formatRelative(client.invitedAt),
            },
            {
              label: "Revenue",
              value: formatCurrencyTotals(client.revenueByCurrency),
            },
            {
              label: "Outstanding",
              value: formatCurrencyTotals(client.outstandingByCurrency),
            },
            {
              label: "Status",
              value: client.pendingInvite
                ? "Invitation pending"
                : client.displayStatus,
              isStatus: true,
            },
          ].map(({ label, value, isStatus }) => (
            <div key={label}>
              <dt className="text-muted-foreground text-xs font-medium">
                {label}
              </dt>
              <dd className="text-foreground mt-1 text-sm font-medium tabular-nums">
                {isStatus ? (
                  <span className="bg-muted text-muted-foreground inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap capitalize">
                    <span
                      aria-hidden="true"
                      className="size-1.5 shrink-0 rounded-full bg-current"
                    />
                    {value}
                  </span>
                ) : (
                  value
                )}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {/* Recent Projects */}
        <div className="border-border bg-card rounded-(--radius-panel) border p-5 shadow-(--shadow-panel)">
          <SectionHeader
            title="Recent projects"
            icon={FolderOpen}
            action={
              onTabSwitch
                ? {
                    label: "All projects →",
                    onClick: () => onTabSwitch("work"),
                  }
                : undefined
            }
          />
          {projectsQuery.isError ? (
            <ClientQueryError
              message="Could not load recent projects."
              retry={() => void projectsQuery.refetch()}
              retrying={projectsQuery.isFetching}
            />
          ) : projectsQuery.isLoading ? (
            <div className="space-y-2">
              {[1, 2].map((i) => (
                <div
                  key={i}
                  className="bg-muted h-10 animate-pulse rounded-lg"
                />
              ))}
            </div>
          ) : recentProjects.length === 0 ? (
            <p className="text-muted-foreground text-xs">No projects yet</p>
          ) : (
            <div className="space-y-2">
              {recentProjects.map((p) => (
                <div
                  key={p.id}
                  className="border-border transition-control hover:bg-muted/40 flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5"
                >
                  <span className="text-foreground min-w-0 truncate text-sm font-medium">
                    {p.name}
                  </span>
                  <span
                    className={cn(
                      "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap capitalize",
                      PROJ_STATUS_PILL[p.status] ??
                        "bg-muted text-muted-foreground",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className="size-1.5 shrink-0 rounded-full bg-current"
                    />
                    {p.status.replace(/_/g, " ")}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Invoices */}
        <div className="border-border bg-card rounded-(--radius-panel) border p-5 shadow-(--shadow-panel)">
          <SectionHeader
            title="Recent invoices"
            icon={Receipt}
            action={
              onTabSwitch
                ? {
                    label: "All invoices →",
                    onClick: () => onTabSwitch("billing"),
                  }
                : undefined
            }
          />
          {invoicesQuery.isError ? (
            <ClientQueryError
              message="Could not load recent invoices."
              retry={() => void invoicesQuery.refetch()}
              retrying={invoicesQuery.isFetching}
            />
          ) : invoicesQuery.isLoading ? (
            <div className="space-y-2">
              {[1, 2].map((i) => (
                <div
                  key={i}
                  className="bg-muted h-10 animate-pulse rounded-lg"
                />
              ))}
            </div>
          ) : recentInvoices.length === 0 ? (
            <p className="text-muted-foreground text-xs">No invoices yet</p>
          ) : (
            <div className="space-y-2">
              {recentInvoices.map((inv) => (
                <div
                  key={inv.id}
                  className="border-border transition-control hover:bg-muted/40 flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <span className="text-foreground font-mono text-xs font-medium tabular-nums">
                      INV-{String(inv.number).padStart(4, "0")}
                    </span>
                    <span className="text-muted-foreground ml-2 text-xs tabular-nums">
                      {formatCurrencyAmount(inv.amountCents, inv.currency)}
                    </span>
                  </div>
                  <span
                    className={cn(
                      "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap capitalize",
                      INV_STATUS_PILL[inv.status] ??
                        "bg-muted text-muted-foreground",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className="size-1.5 shrink-0 rounded-full bg-current"
                    />
                    {inv.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Activity preview */}
      {activityQuery.isError ? (
        <ClientQueryError
          message="Could not load recent activity."
          retry={() => void activityQuery.refetch()}
          retrying={activityQuery.isFetching}
        />
      ) : (
        recentActivity.length > 0 && (
          <div className="border-border bg-card rounded-(--radius-panel) border p-5 shadow-(--shadow-panel)">
            <SectionHeader
              title="Recent activity"
              icon={Activity}
              action={
                onTabSwitch
                  ? {
                      label: "Full history →",
                      onClick: () => onTabSwitch("intelligence"),
                    }
                  : undefined
              }
            />
            <div className="space-y-3">
              {recentActivity.map((a) => (
                <div key={a.id} className="flex items-start gap-3">
                  <div
                    className="bg-accent-blue mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
                    aria-hidden="true"
                  />
                  <div className="flex min-w-0 flex-1 items-center justify-between gap-4">
                    <p className="text-foreground text-sm">
                      {formatActivityLabel(
                        a.eventType,
                        a.metadata as Record<string, unknown>,
                      )}
                    </p>
                    <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                      {formatRelative(a.createdAt.toISOString())}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )
      )}
    </div>
  );
}
