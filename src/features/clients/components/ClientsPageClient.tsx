"use client";

import { useState, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { trpc } from "@/trpc/client";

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

import type { ClientListItem } from "../client.types";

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
    outstandingByCurrency: [],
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
    sortCurrency,
    sortCurrencies,
    setSortCurrency,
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
  const openFromUrl = useSearchParams().get("new") === "1";

  function closeAddModal() {
    setAddModalOpen(false);
    const url = new URL(window.location.href);
    if (url.searchParams.get("new") === "1") {
      url.searchParams.delete("new");
      window.history.replaceState(null, "", url);
    }
  }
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

  const { selectedClients, exportRows } = getClientCsvRows(
    clients,
    filteredClients,
    selected,
  );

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

  const addModal = (
    <AddClientModal
      open={canManage && (addModalOpen || openFromUrl)}
      onClose={closeAddModal}
      onSuccess={invalidate}
    />
  );

  if (isLoading) {
    return (
      <>
        {addModal}
        <div
          className="mx-auto max-w-7xl space-y-4"
          role="status"
          aria-label="Loading clients"
        >
          <div
            className="flex flex-wrap justify-between gap-3"
            aria-hidden="true"
          >
            <div className="space-y-2">
              <Skeleton className="h-8 w-24" />
              <Skeleton className="h-5 w-60" />
            </div>
            <Skeleton className="h-9 w-52" />
          </div>
          <div
            className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3"
            aria-hidden="true"
          >
            {[1, 2, 3].map((id) => (
              <Skeleton
                key={id}
                className="h-[70px] rounded-(--radius-panel) last:col-span-full sm:last:col-span-1"
              />
            ))}
          </div>
          <Skeleton className="h-52 rounded-(--radius-panel) sm:h-32 lg:h-[117px] pointer-coarse:h-[265px]" />
          <div
            className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-3"
            aria-hidden="true"
          >
            {[1, 2, 3].map((id) => (
              <Skeleton key={id} className="h-56 rounded-(--radius-panel)" />
            ))}
          </div>
        </div>
      </>
    );
  }

  if (isError) {
    return (
      <div className="mx-auto max-w-7xl space-y-4">
        {addModal}
        <h1 className="text-2xl font-semibold tracking-tight">Clients</h1>
        <ClientQueryError
          message="Could not load clients."
          retry={() => void refetch()}
          retrying={isFetching}
        />
      </div>
    );
  }

  return (
    <div className="@container mx-auto max-w-7xl space-y-4">
      <ClientsHeader
        canManage={canManage}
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
          outstandingByCurrency: stats.outstandingByCurrency,
        }}
        statFilter={statFilter}
        setStatFilter={setStatFilter}
      />

      <ClientsFilterBar
        view={view}
        setView={setView}
        search={search}
        setSearch={setSearch}
        counts={counts}
        statusFilter={statusFilter}
        setStatusFilter={setStatusFilter}
        totalFiltered={totalFiltered}
        sort={sort}
        setSort={setSort}
        sortCurrency={sortCurrency}
        sortCurrencies={sortCurrencies}
        setSortCurrency={setSortCurrency}
      />

      {/* Content */}
      {visibleClients.length === 0 ? (
        <ClientsEmptyState
          empty={clients.length === 0}
          clearFilters={clearFilters}
          onAddClient={canManage ? () => setAddModalOpen(true) : undefined}
        />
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
          allSelected={allSelected}
          someSelected={someSelected}
          role={role}
        />
      )}

      {canLoadMore && (
        <div className="flex justify-center">
          <Button variant="outline" onClick={loadMore}>
            Load more results
          </Button>
        </div>
      )}

      {isFetching && (
        <p role="status" className="text-muted-foreground text-xs">
          Refreshing clients…
        </p>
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
      {addModal}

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
        onDeleted={removeSelected}
        onAttemptSettled={invalidate}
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
