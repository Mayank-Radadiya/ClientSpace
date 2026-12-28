"use client";

import { useMemo, useState, type ReactNode } from "react";
import { trpc } from "@/trpc/client";
import { Button } from "@/components/ui/button";
import type { ListInvoicesInput } from "../schemas";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { useInvoiceFilters } from "../hooks/useInvoiceFilters";
import { useInvoicePdfPolling } from "../hooks/useInvoicePdfPolling";
import { getInvoicePdfState } from "../lib/invoice-pdf-state";
import {
  dateBounds,
  type InvoiceListResult,
  formatInvoiceListCsv,
  summarizeInvoiceAmounts,
  type InvoiceDateRange,
  type ListedInvoice,
} from "../lib/invoice-list";
import { InvoiceList } from "./InvoiceList";
import { InvoiceToolbar } from "./InvoiceToolbar";

type Cursor = NonNullable<ListInvoicesInput["cursor"]>;
const EMPTY_INVOICES: ListedInvoice[] = [];

export function InvoiceCollection({
  invoices: snapshot,
  initialPage,
  projectId,
  userRole,
  onCreateClick,
  projectNames,
  children,
}: {
  invoices: ListedInvoice[] | null;
  initialPage?: InvoiceListResult | null;
  projectId?: string;
  userRole: string;
  onCreateClick?: () => void;
  projectNames?: ReadonlyMap<string, string>;
  children?: ReactNode;
}) {
  const {
    search,
    setSearch,
    debouncedSearch,
    status,
    setStatus,
    sortBy,
    sortDir,
    toggleSort,
    hasActiveFilters,
    resetFilters,
  } = useInvoiceFilters();
  const [dateRange, setDateRange] = useState<InvoiceDateRange>({
    preset: "all",
  });
  const router = useRouter();
  const utils = trpc.useUtils();
  const [exporting, setExporting] = useState(false);
  const filters = useMemo(() => {
    const bounds =
      dateRange.preset === "all" ? null : dateBounds(dateRange, new Date());
    return {
      projectId,
      search: debouncedSearch.trim() || undefined,
      status: status === "all" ? undefined : status,
      sortBy,
      sortDir,
      from: bounds?.[0].toISOString(),
      to: bounds?.[1].toISOString(),
    };
  }, [projectId, dateRange, status, debouncedSearch, sortBy, sortDir]);
  const [history, setHistory] = useState<{
    filters: ListInvoicesInput;
    cursors: Cursor[];
  }>({ filters, cursors: [] });
  const cursors = history.filters === filters ? history.cursors : [];
  const cursor = cursors.at(-1);
  const remote = Boolean(
    projectId ||
    cursor ||
    hasActiveFilters ||
    dateRange.preset !== "all" ||
    sortBy !== "issued" ||
    sortDir !== "desc",
  );
  const query = trpc.invoices.list.useQuery(
    { ...filters, cursor },
    { enabled: remote, staleTime: 0, refetchOnMount: "always" },
  );
  const page = remote ? query.data : initialPage;
  const visibleInvoices =
    page?.items ?? (remote ? EMPTY_INVOICES : (snapshot ?? EMPTY_INVOICES));
  const refresh = () => {
    if (remote) void query.refetch();
    router.refresh();
  };
  useInvoicePdfPolling(
    visibleInvoices.some(
      ({ status, pdfStatus }) =>
        getInvoicePdfState(status, pdfStatus) === "preparing",
    ),
    refresh,
  );
  const summaries =
    page?.summaries ??
    summarizeInvoiceAmounts(visibleInvoices).map((row) => ({
      ...row,
      paidCount: row.paid.length,
      outstandingCount: row.outstanding.length,
    }));
  const counts = {
    all: visibleInvoices.length,
    draft: 0,
    sent: 0,
    paid: 0,
    overdue: 0,
  };
  if (!page) for (const invoice of visibleInvoices) counts[invoice.status]++;
  const total = page?.totalCount ?? visibleInvoices.length;
  async function exportCsv() {
    setExporting(true);
    try {
      const all: ListedInvoice[] = [];
      let next: Cursor | null = null;
      do {
        const batch: InvoiceListResult = await utils.client.invoices.list.query(
          { ...filters, cursor: next ?? undefined },
        );
        all.push(...batch.items);
        next = batch.nextCursor;
      } while (next);
      const blob = new Blob([formatInvoiceListCsv(all)], {
        type: "text/csv;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `invoices_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success("Exported " + all.length + " invoices.");
    } catch {
      toast.error("Could not export all invoices. Please try again.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <>
      <InvoiceToolbar
        search={search}
        onSearchChange={setSearch}
        status={status}
        onStatusChange={setStatus}
        dateRange={dateRange}
        onDateRangeChange={setDateRange}
        hasActiveFilters={hasActiveFilters || dateRange.preset !== "all"}
        onResetFilters={() => {
          resetFilters();
          setDateRange({ preset: "all" });
        }}
        totalCount={snapshot === null && !page ? null : total}
        visibleCount={visibleInvoices.length}
        counts={page?.counts ?? counts}
        sortBy={sortBy}
        sortDir={sortDir}
        onSortByChange={toggleSort}
        onExportCSV={exportCsv}
        exportDisabled={
          !visibleInvoices.length || exporting || search !== debouncedSearch
        }
      >
        {children}
      </InvoiceToolbar>
      {remote && query.isPending ? (
        <p role="status">Loading invoices…</p>
      ) : (
        <InvoiceList
          key={JSON.stringify([filters, cursor])}
          statusFilter={status}
          rows={visibleInvoices}
          projectNames={projectNames}
          summaries={summaries}
          isError={remote ? query.isError : snapshot === null}
          onRefresh={refresh}
          hasActiveFilters={hasActiveFilters || dateRange.preset !== "all"}
          sortBy={sortBy}
          sortDir={sortDir}
          onSortChange={toggleSort}
          canManage={userRole === "owner" || userRole === "admin"}
          onCreateClick={onCreateClick}
        />
      )}
      {(cursor || page?.nextCursor) && (
        <nav
          aria-label="Invoice pages"
          className="flex items-center justify-between gap-3"
        >
          <Button
            variant="outline"
            size="sm"
            disabled={!cursor}
            onClick={() =>
              setHistory({ filters, cursors: cursors.slice(0, -1) })
            }
          >
            Previous
          </Button>
          <span className="text-muted-foreground text-sm tabular-nums">
            Page {cursors.length + 1}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={!page?.nextCursor}
            onClick={() => {
              if (page?.nextCursor)
                setHistory({ filters, cursors: [...cursors, page.nextCursor] });
            }}
          >
            Next
          </Button>
        </nav>
      )}
    </>
  );
}
