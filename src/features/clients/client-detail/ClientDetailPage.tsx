"use client";

import { useRouter } from "next/navigation";
import { useQueryState } from "nuqs";
import { trpc } from "@/trpc/client";
import { motion, useReducedMotion } from "motion/react";
import { ArrowLeft, Edit2, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { ClientAvatar } from "../components/ClientAvatar";
import { ClientLifecycleSelector } from "../components/ClientLifecycleSelector";
import {
  ClientHealthBanner,
  computeHealthAlert,
} from "../components/ClientHealthBanner";
import { EditClientModal } from "../components/EditClientModal";
import { DeleteClientModal } from "../components/DeleteClientModal";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { CreateProjectDialog } from "@/features/projects/components/createProject/CreateProjectDialog";
import { ClientQueryError } from "../components/ClientQueryError";
import { formatCents } from "../utils/formatters";
import { clientIdSchema } from "../schemas";
import { useState } from "react";

// Tab content components
import { OverviewTab } from "./tabs/OverviewTab";
import { ProjectsTab } from "./tabs/ProjectsTab";
import { InvoicesTab } from "./tabs/InvoicesTab";
import { FilesTab } from "./tabs/FilesTab";
import { ActivityTab } from "./tabs/ActivityTab";
import { NotesFeedSection } from "./intelligence/NotesFeedSection";

// ─── Tab config ───────────────────────────────────────────────────────────────

type Tab = "overview" | "work" | "billing" | "intelligence";

const TABS: { id: Tab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "work", label: "Work" },
  { id: "billing", label: "Billing" },
  { id: "intelligence", label: "Intelligence" },
];

// ─── KPI Metric block ─────────────────────────────────────────────────────────

function MetricBlock({
  value,
  label,
  highlight,
}: {
  value: string;
  label: string;
  highlight?: boolean;
}) {
  return (
    <div className="text-center">
      <p
        className={cn(
          "text-lg leading-tight font-semibold tabular-nums",
          highlight ? "text-warning" : "text-foreground",
        )}
      >
        {value}
      </p>
      <p className="text-muted-foreground mt-0.5 text-xs font-medium">
        {label}
      </p>
    </div>
  );
}

// ─── Separator ────────────────────────────────────────────────────────────────

function MetricSep() {
  return <div className="bg-border h-10 w-px shrink-0" aria-hidden="true" />;
}

// ─── Main page ────────────────────────────────────────────────────────────────

export function ClientDetailPage({
  clientId,
  role,
}: {
  clientId: string;
  role: "owner" | "admin" | "member" | "client";
}) {
  const router = useRouter();
  const utils = trpc.useUtils();
  const reducedMotion = useReducedMotion();
  const validClientId = clientIdSchema.safeParse({ clientId }).success;

  // URL-persisted tab state via nuqs
  const [activeTab, setActiveTab] = useQueryState<Tab>("tab", {
    defaultValue: "overview",
    parse: (v): Tab =>
      (["overview", "work", "billing", "intelligence"] as Tab[]).includes(
        v as Tab,
      )
        ? (v as Tab)
        : "overview",
    serialize: (v) => v,
    history: "push",
  });

  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [projectOpen, setProjectOpen] = useState(false);

  // ─── Data ──────────────────────────────────────────────────────────────────

  const {
    data: client,
    isLoading,
    error,
    isFetching,
    refetch,
  } = trpc.clients.getClientById.useQuery(
    { clientId },
    { enabled: validClientId },
  );

  const projectsQuery = trpc.clients.getClientProjects.useQuery(
    { clientId },
    {
      enabled: !!client && (activeTab === "work" || activeTab === "overview"),
      staleTime: 60_000,
    },
  );

  const invoicesQuery = trpc.clients.getClientInvoices.useQuery(
    { clientId },
    {
      enabled: !!client,
      staleTime: 60_000,
    },
  );

  const activityQuery = trpc.clients.getClientActivity.useQuery(
    { clientId },
    {
      enabled:
        !!client && (activeTab === "intelligence" || activeTab === "overview"),
      staleTime: 60_000,
    },
  );

  // ─── Derived state ─────────────────────────────────────────────────────────

  const canManage = role === "owner" || role === "admin";
  const canCreateProject = role !== "client";

  // Lifecycle status — fallback to deriving from displayStatus for existing clients
  const lifecycleStatus =
    client?.lifecycleStatus ??
    (client?.displayStatus === "archived"
      ? "archived"
      : client?.displayStatus === "pending"
        ? "prospect"
        : "active");

  // Health alert computation
  const healthAlert = client
    ? computeHealthAlert({
        outstandingAmountCents: client.outstandingAmountCents,
        lastActivityAt: client.lastActivityAt,
        activeProjectCount: client.activeProjectCount,
        invitedAt: client.invitedAt,
        lifecycleStatus,
        invoices: invoicesQuery.data,
        onCreateProject: canCreateProject
          ? () => setProjectOpen(true)
          : undefined,
        onAddNote: () => setActiveTab("intelligence"),
        onViewInvoice: () => setActiveTab("billing"),
      })
    : null;

  // ─── Loading state ─────────────────────────────────────────────────────────

  if (isLoading) {
    return (
      <div className="bg-background min-h-screen p-6 md:p-10">
        <div className="mx-auto max-w-5xl space-y-6">
          <div className="bg-muted h-8 w-32 animate-pulse rounded-lg" />
          <div className="bg-muted h-36 animate-pulse rounded-2xl" />
          <div className="bg-muted h-12 animate-pulse rounded-xl" />
          <div className="bg-muted h-64 animate-pulse rounded-2xl" />
        </div>
      </div>
    );
  }

  if (validClientId && error && error.data?.code !== "NOT_FOUND") {
    return (
      <div className="mx-auto max-w-5xl p-6 md:p-10">
        <ClientQueryError
          message="Could not load this client."
          retry={() => void refetch()}
          retrying={isFetching}
        />
      </div>
    );
  }

  if (!validClientId || error || !client) {
    return (
      <div className="bg-background flex min-h-screen items-center justify-center p-6">
        <div className="text-center">
          <p className="text-foreground text-2xl font-bold">Client not found</p>
          <p className="text-muted-foreground mt-2 text-sm">
            This client may have been deleted or you don&apos;t have access.
          </p>
          <button
            type="button"
            onClick={() => router.push("/clients")}
            className="bg-primary hover:bg-primary-hover text-primary-foreground transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background mt-6 cursor-pointer rounded-lg px-5 py-2.5 text-sm font-medium shadow-(--shadow-primary) focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none motion-safe:active:scale-[0.985] pointer-coarse:min-h-11"
          >
            Back to Clients
          </button>
        </div>
      </div>
    );
  }

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="bg-background text-foreground min-h-screen">
      <div className="mx-auto max-w-5xl px-6 py-8 md:px-10">
        {/* Back nav */}
        <motion.button
          type="button"
          initial={reducedMotion ? false : { opacity: 0, x: -6 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{
            duration: reducedMotion ? 0 : 0.16,
            ease: [0.25, 1, 0.5, 1],
          }}
          onClick={() => router.push("/clients")}
          className="text-link hover:text-link/80 transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background mb-4 inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-1 py-1 text-sm font-medium focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none pointer-coarse:min-h-11"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          All clients
        </motion.button>

        {/* Hero card */}
        <motion.div
          initial={reducedMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: reducedMotion ? 0 : 0.18,
            ease: [0.25, 1, 0.5, 1],
          }}
          className="border-border bg-card mb-4 overflow-hidden rounded-(--radius-panel) border p-5 shadow-(--shadow-panel)"
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            {/* Identity */}
            <div className="flex min-w-0 items-center gap-4">
              <ClientAvatar
                companyName={client.companyName}
                contactName={client.contactName}
                email={client.email}
                size="lg"
              />
              <div className="min-w-0 break-words">
                <h1 className="text-foreground text-2xl font-semibold tracking-tight">
                  {client.companyName || client.email}
                </h1>
                {client.contactName && (
                  <p className="text-muted-foreground text-sm">
                    {client.contactName}
                  </p>
                )}
                <p className="text-muted-foreground text-xs">{client.email}</p>
                <div className="mt-2">
                  <ClientLifecycleSelector
                    clientId={clientId}
                    currentStatus={lifecycleStatus}
                    role={role}
                    onSuccess={() => {
                      utils.clients.getClientById.invalidate({ clientId });
                    }}
                  />
                </div>
              </div>
            </div>

            {/* KPI strip */}
            <div
              className="flex flex-wrap items-center gap-3 sm:gap-5"
              role="group"
              aria-label="Client metrics"
            >
              <MetricBlock
                value={String(client.activeProjectCount)}
                label="Projects"
              />
              <MetricSep />
              <MetricBlock
                value={
                  client.outstandingAmountCents > 0
                    ? formatCents(client.outstandingAmountCents)
                    : "—"
                }
                label="Outstanding"
                highlight={client.outstandingAmountCents > 0}
              />
              <MetricSep />
              <MetricBlock
                value={formatCents(client.totalRevenueCents)}
                label="Revenue"
              />
            </div>
          </div>

          {/* Action bar */}
          {canManage && (
            <div className="border-border mt-4 flex items-center gap-2 border-t pt-4">
              <button
                type="button"
                id="client-edit-btn"
                onClick={() => setEditOpen(true)}
                className="border-input bg-card text-foreground hover:bg-accent-blue-soft hover:border-accent-blue/45 transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium shadow-(--shadow-control) focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none motion-safe:active:scale-[0.985] pointer-coarse:min-h-11"
              >
                <Edit2 className="h-3.5 w-3.5" aria-hidden="true" /> Edit
              </button>
              <button
                type="button"
                id="client-delete-btn"
                onClick={() => setDeleteOpen(true)}
                className="border-danger/30 bg-card text-danger hover:bg-danger-soft hover:border-danger/50 transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium shadow-(--shadow-control) focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none motion-safe:active:scale-[0.985] pointer-coarse:min-h-11"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete
              </button>
            </div>
          )}
        </motion.div>

        {/* Health alert banner */}
        <ClientHealthBanner
          clientId={clientId}
          alert={healthAlert}
          role={role}
        />

        {/* Tab nav */}
        <div
          className="border-border mb-5 flex gap-1 overflow-x-auto border-b"
          role="tablist"
          aria-label="Client sections"
        >
          {TABS.map((tab) => (
            <button
              type="button"
              key={tab.id}
              id={`tab-${tab.id}`}
              role="tab"
              aria-selected={activeTab === tab.id}
              aria-controls={`tabpanel-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background relative shrink-0 cursor-pointer rounded-t-lg px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none pointer-coarse:min-h-11",
                activeTab === tab.id
                  ? "bg-accent-blue-soft text-accent-blue"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {tab.label}
              {activeTab === tab.id && (
                <motion.div
                  layoutId="tab-indicator"
                  className="bg-accent-blue absolute right-0 bottom-0 left-0 h-[2px]"
                  transition={
                    reducedMotion
                      ? { duration: 0 }
                      : { duration: 0.16, ease: [0.25, 1, 0.5, 1] }
                  }
                />
              )}
            </button>
          ))}
        </div>

        {/* Tab panels */}
        <motion.div
          key={activeTab}
          id={`tabpanel-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`tab-${activeTab}`}
          initial={reducedMotion ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: reducedMotion ? 0 : 0.16,
            ease: [0.25, 1, 0.5, 1],
          }}
        >
          {/* ── OVERVIEW ── */}
          {activeTab === "overview" && (
            <OverviewTab
              client={client}
              projectsQuery={projectsQuery}
              invoicesQuery={invoicesQuery}
              activityQuery={activityQuery}
              onTabSwitch={setActiveTab}
            />
          )}

          {/* ── WORK ── */}
          {activeTab === "work" && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-foreground text-base font-semibold">
                  Projects
                </h2>
                {canCreateProject && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setProjectOpen(true)}
                  >
                    Create project
                  </Button>
                )}
              </div>
              {projectsQuery.isError ? (
                <ClientQueryError
                  message="Could not load this client’s projects."
                  retry={() => void projectsQuery.refetch()}
                  retrying={projectsQuery.isFetching}
                />
              ) : (
                <>
                  <ProjectsTab clientId={clientId} query={projectsQuery} />
                  {projectsQuery.data && (
                    <FilesTab projects={projectsQuery.data} />
                  )}
                </>
              )}
            </div>
          )}

          {/* ── BILLING ── */}
          {activeTab === "billing" &&
            (invoicesQuery.isError ? (
              <ClientQueryError
                message="Could not load this client’s invoices."
                retry={() => void invoicesQuery.refetch()}
                retrying={invoicesQuery.isFetching}
              />
            ) : (
              <InvoicesTab clientId={clientId} query={invoicesQuery} />
            ))}

          {/* ── INTELLIGENCE ── */}
          {activeTab === "intelligence" && (
            <div className="space-y-8">
              {/* Notes section */}
              <section aria-labelledby="notes-heading">
                <h2
                  id="notes-heading"
                  className="text-foreground mb-3 text-sm font-semibold"
                >
                  Team notes
                </h2>
                <NotesFeedSection clientId={clientId} role={role} />
              </section>

              {/* Activity section */}
              <section aria-labelledby="activity-heading">
                <h2
                  id="activity-heading"
                  className="text-foreground mb-3 text-sm font-semibold"
                >
                  Activity
                </h2>
                {activityQuery.isError ? (
                  <ClientQueryError
                    message="Could not load this client’s activity."
                    retry={() => void activityQuery.refetch()}
                    retrying={activityQuery.isFetching}
                  />
                ) : (
                  <ActivityTab clientId={clientId} query={activityQuery} />
                )}
              </section>
            </div>
          )}
        </motion.div>
      </div>

      {/* Modals */}
      <EditClientModal
        open={editOpen}
        client={client}
        onClose={() => setEditOpen(false)}
        onSuccess={(msg: string) => toast.success(msg)}
        onError={(msg: string) => toast.error(msg)}
        onInvalidate={() => {
          utils.clients.getClientById.invalidate({ clientId });
          utils.clients.getBootstrap.invalidate();
        }}
      />
      <DeleteClientModal
        clients={deleteOpen ? [client] : []}
        onClose={() => setDeleteOpen(false)}
        onSuccess={(message) => toast.success(message)}
        onError={(message) => toast.error(message)}
        onDeleted={() => router.push("/clients")}
        onAttemptSettled={() => {
          void utils.clients.getBootstrap.invalidate();
          void utils.clients.getClientById.invalidate({ clientId });
        }}
      />
      {canCreateProject && (
        <CreateProjectDialog
          key={clientId}
          open={projectOpen}
          onOpenChange={setProjectOpen}
          clients={[client]}
          defaultClientId={clientId}
          onCreated={() => {
            void utils.clients.getClientById.invalidate({ clientId });
            void utils.clients.getClientProjects.invalidate({ clientId });
          }}
        />
      )}
    </div>
  );
}
