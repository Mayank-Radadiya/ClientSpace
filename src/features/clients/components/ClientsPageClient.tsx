"use client";

import { useState, useCallback } from "react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc/client";

import { useClients } from "../hooks/useClients";
import { useClientSheet } from "../hooks/useClientSheet";
import { useBulkSelect } from "../hooks/useBulkSelect";
import { formatClientCsv, getClientCsvRows } from "../utils/client-csv";

// Components
import { ClientsHeader } from "./ClientsHeader";
import { ClientsPremiumStats } from "./ClientsPremiumStats";
import { ClientsFilterBar } from "./ClientsFilterBar";
import { ClientsEmptyState } from "./ClientsEmptyState";
import { ClientsGrid } from "./ClientsGrid";
import { ClientsList } from "./ClientsList";
import { ClientDetailSheet } from "./ClientDetailSheet";
import { AddClientModal } from "./AddClientModal";
import { EditClientModal } from "./EditClientModal";
import { DeleteClientModal } from "./DeleteClientModal";
import { BulkActionBar } from "./BulkActionBar";
import { ClientQueryError } from "./ClientQueryError";

import type { ClientListItem, ClientDisplayStatus } from "../client.types";

type Role = "owner" | "admin" | "member" | "client";

type ClientsPageClientProps = {
  role: Role;
};

export function ClientsPageClient({ role }: ClientsPageClientProps) {
  const utils = trpc.useUtils();
  const canManage = role === "owner" || role === "admin";

  const { data, isFetching, isLoading, isError, refetch } =
    trpc.clients.getBootstrap.useQuery();

  const clients = data?.clients ?? [];
  const stats = data?.stats ?? {
    totalClients: 0,
    activeClients: 0,
    activeProjects: 0,
    outstandingInvoicesCents: 0,
  };

  const {
    view,
    setView,
    search,
    setSearch,
    statusFilter,
    setStatusFilter,
    statFilter,
    setStatFilter,
    sort,
    setSort,
    counts,
    totalFiltered,
    filteredClients,
    visibleClients,
    canLoadMore,
    loadMore,
    clearFilters,
  } = useClients({ clients });

  const { isOpen, setIsOpen, selectedClient, tab, setTab } =
    useClientSheet(clients);

  // ── Modal state ────────────────────────────────────────────────────────────
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editModalClient, setEditModalClient] = useState<ClientListItem | null>(
    null,
  );
  const [deleteRequest, setDeleteRequest] = useState<{
    clients: readonly ClientListItem[];
    bulk: boolean;
  } | null>(null);

  // ── Bulk select ────────────────────────────────────────────────────────────
  const allIds = visibleClients.map((c) => c.id);
  const {
    selected,
    toggle,
    selectAll,
    clearAll,
    removeSelected,
    allSelected,
    someSelected,
  } = useBulkSelect({ ids: allIds });

  // ── Mutations ──────────────────────────────────────────────────────────────
  const archiveMutation = trpc.clients.archiveClient.useMutation({
    onSuccess: (_, { clientId }) => {
      utils.clients.getBootstrap.invalidate();
      const client = clients.find((c) => c.id === clientId);
      toast.success(`${client?.companyName ?? "Client"} archived`, {
        action: {
          label: "Undo",
          onClick: () => unarchiveMutation.mutate({ clientId }),
        },
      });
    },
    onError: (err) => toast.error(err.message || "Failed to archive client"),
  });

  const unarchiveMutation = trpc.clients.unarchiveClient.useMutation({
    onSuccess: () => utils.clients.getBootstrap.invalidate(),
    onError: (error) =>
      toast.error(error.message || "Could not restore client"),
  });

  const invalidate = useCallback(() => {
    utils.clients.getBootstrap.invalidate();
  }, [utils]);

  // ── Status change (toggle active ↔ archived) ───────────────────────────────
  function handleStatusChange(id: string, newStatus: ClientDisplayStatus) {
    if (newStatus === "archived") {
      archiveMutation.mutate({ clientId: id });
    } else if (newStatus === "active") {
      unarchiveMutation.mutate({ clientId: id });
    }
    // inactive / pending are derived — not user-settable via DB
  }

  const exportRows = getClientCsvRows(clients, filteredClients, selected);
  const selectedClients = selected.size > 0 ? exportRows : [];

  function handleBulkArchive() {
    selectedClients.forEach(({ id }) =>
      archiveMutation.mutate({ clientId: id }),
    );
    clearAll();
  }

  function handleBulkDelete() {
    if (selectedClients.length > 0) {
      setDeleteRequest({ clients: selectedClients, bulk: true });
    }
  }

  function handleSingleDelete(client: ClientListItem) {
    setDeleteRequest({ clients: [client], bulk: false });
  }

  function handleExport() {
    const csv = formatClientCsv(exportRows);
    if (csv === null) return;

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "clients.csv";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);

    const count = exportRows.length;
    toast.success(`Exported ${count} client${count === 1 ? "" : "s"}`);
  }

  // ── Sheet queries ─────────────────────────────────────────────────────────
  const selectedClientId = selectedClient?.id;

  const projectsQuery = trpc.clients.getClientProjects.useQuery(
    { clientId: selectedClientId ?? "00000000-0000-0000-0000-000000000000" },
    {
      enabled:
        isOpen &&
        !!selectedClientId &&
        (tab === "projects" || tab === "overview"),
    },
  );

  const invoicesQuery = trpc.clients.getClientInvoices.useQuery(
    { clientId: selectedClientId ?? "00000000-0000-0000-0000-000000000000" },
    {
      enabled:
        isOpen &&
        !!selectedClientId &&
        (tab === "invoices" || tab === "overview"),
    },
  );

  const activityQuery = trpc.clients.getClientActivity.useQuery(
    { clientId: selectedClientId ?? "00000000-0000-0000-0000-000000000000" },
    {
      enabled:
        isOpen &&
        !!selectedClientId &&
        (tab === "activity" || tab === "overview"),
    },
  );

  // ── Loading skeleton ──────────────────────────────────────────────────────
  if (isLoading) {
    return (
      <div className="bg-background border-border text-foreground relative mb-8 min-h-[calc(100vh-2rem)] w-full overflow-hidden rounded-2xl border p-6 shadow-lg md:p-10">
        <div className="relative z-10 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="w-full max-w-72 space-y-2">
              <div className="bg-muted h-8 w-48 max-w-full animate-pulse rounded-lg" />
              <div className="bg-muted h-4 w-full animate-pulse rounded-lg" />
            </div>
            <div className="bg-muted h-10 w-36 animate-pulse rounded-xl" />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="bg-muted h-28 animate-pulse rounded-xl" />
            ))}
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="bg-muted h-40 animate-pulse rounded-xl" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <ClientQueryError
        message="Could not load clients."
        retry={() => void refetch()}
        retrying={isFetching}
      />
    );
  }

  return (
    <div className="relative min-h-[calc(100vh-2rem)] w-full overflow-hidden rounded-2xl bg-[#F4F4F8] p-6 shadow-[0_2px_12px_rgba(0,0,0,0.03)] transition-colors duration-300 md:p-10 dark:bg-[#0A0A0F] dark:shadow-none">
      {/* Background gradients */}
      <div className="pointer-events-none absolute top-0 right-0 h-[600px] w-[600px] translate-x-1/4 -translate-y-1/4 rounded-full bg-[radial-gradient(circle,rgba(79,127,255,0.04)_0%,transparent_70%)] dark:hidden" />
      <div className="pointer-events-none absolute right-0 bottom-0 hidden h-[800px] w-[800px] translate-x-1/4 translate-y-1/4 rounded-full bg-[radial-gradient(circle,rgba(79,127,255,0.06)_0%,transparent_70%)] dark:block" />

      {/* SVG noise texture */}
      <div
        className="pointer-events-none absolute inset-0 opacity-0 mix-blend-overlay dark:opacity-30"
        style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E")`,
        }}
      />

      <div className="relative z-10 mx-auto max-w-7xl space-y-6">
        <ClientsHeader
          view={view}
          setView={setView}
          search={search}
          setSearch={setSearch}
          role={role}
          onAddClient={() => setAddModalOpen(true)}
          onExport={handleExport}
          exportDisabled={exportRows.length === 0}
          selectedCount={selectedClients.length}
          stats={stats}
        />

        <ClientsPremiumStats
          stats={{
            totalClients: stats.totalClients,
            activeProjects: stats.activeProjects,
            outstandingInvoicesCents: stats.outstandingInvoicesCents,
          }}
          statFilter={statFilter}
          setStatFilter={setStatFilter}
        />

        <ClientsFilterBar
          counts={counts}
          statusFilter={statusFilter}
          setStatusFilter={setStatusFilter}
          totalFiltered={totalFiltered}
          sort={sort}
          setSort={setSort}
        />

        {/* Content */}
        {visibleClients.length === 0 ? (
          <ClientsEmptyState clearFilters={clearFilters} />
        ) : view === "grid" ? (
          <ClientsGrid
            clients={visibleClients}
            selected={selected}
            onToggle={toggle}
            onEdit={(client) => setEditModalClient(client)}
            onDelete={handleSingleDelete}
            onArchive={(client) =>
              archiveMutation.mutate({ clientId: client.id })
            }
            onStatusChange={handleStatusChange}
            role={role}
          />
        ) : (
          <ClientsList
            clients={visibleClients}
            selected={selected}
            onToggleAll={allSelected ? () => removeSelected(allIds) : selectAll}
            onToggle={toggle}
            onEdit={(client) => setEditModalClient(client)}
            onDelete={handleSingleDelete}
            onArchive={(client) =>
              archiveMutation.mutate({ clientId: client.id })
            }
            onStatusChange={handleStatusChange}
            allSelected={allSelected}
            someSelected={someSelected}
            role={role}
          />
        )}

        {canLoadMore && (
          <div className="mt-8 flex justify-center">
            <button
              onClick={loadMore}
              className="border-border bg-muted/50 text-foreground hover:bg-primary/5 hover:text-primary rounded-full border px-8 py-3 text-[10px] font-bold tracking-[0.2em] uppercase transition-all hover:border-[primary]/50"
            >
              Load More Results
            </button>
          </div>
        )}
      </div>

      {/* Syncing indicator */}
      {isFetching && (
        <div className="border-border bg-card absolute right-6 bottom-6 flex items-center gap-3 rounded-full border px-4 py-2 shadow-2xl backdrop-blur-xl">
          <div className="bg-primary/70 h-2 w-2 animate-pulse rounded-full" />
          <span className="text-muted-foreground text-[10px] font-bold tracking-[0.2em] uppercase">
            Syncing Data
          </span>
        </div>
      )}

      {/* Slide-over Detail Panel (quick preview) */}
      <ClientDetailSheet
        isOpen={isOpen}
        setIsOpen={setIsOpen}
        selectedClient={selectedClient}
        tab={tab}
        setTab={setTab}
        projectsQuery={projectsQuery}
        invoicesQuery={invoicesQuery}
        activityQuery={activityQuery}
        onClientArchived={() => utils.clients.getBootstrap.invalidate()}
      />

      {/* Modals */}
      <AddClientModal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        onSuccess={invalidate}
      />

      <EditClientModal
        open={!!editModalClient}
        client={editModalClient}
        onClose={() => setEditModalClient(null)}
        onSuccess={(msg) => toast.success(msg)}
        onError={(msg) => toast.error(msg)}
        onInvalidate={invalidate}
      />

      <DeleteClientModal
        clients={deleteRequest?.clients ?? []}
        bulk={deleteRequest?.bulk}
        onClose={() => setDeleteRequest(null)}
        onSuccess={(message) => toast.success(message)}
        onError={(message) => toast.error(message)}
        onDeleted={(ids) => {
          removeSelected(ids);
          invalidate();
        }}
      />

      {canManage && (
        <BulkActionBar
          count={selectedClients.length}
          onClear={clearAll}
          onArchive={handleBulkArchive}
          onDelete={handleBulkDelete}
          onExport={handleExport}
          archiving={archiveMutation.isPending}
        />
      )}
    </div>
  );
}
