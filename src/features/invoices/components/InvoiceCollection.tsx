"use client";

import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc/client";
import { useInvoiceFilters } from "../hooks/useInvoiceFilters";
import {
  filterInvoicesByDate,
  formatInvoiceListCsv,
  summarizeInvoiceAmounts,
  type InvoiceDateRange,
  type InvoiceListResult,
  type ListedInvoice,
} from "../lib/invoice-list";
import { InvoiceList } from "./InvoiceList";
import { InvoiceToolbar } from "./InvoiceToolbar";

const EMPTY_INVOICES: ListedInvoice[] = [];

export function InvoiceCollection({
  projectId,
  initialInvoices,
  userRole,
  onCreateClick,
  children,
}: {
  projectId?: string;
  initialInvoices?: InvoiceListResult;
  userRole: string;
  onCreateClick?: () => void;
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
  const { data, isLoading, isError, refetch } = trpc.invoices.list.useQuery(
    { projectId },
    {
      initialData: initialInvoices,
      // Refresh server-prefetched rows after navigating back from a save.
      refetchOnMount: "always",
      refetchInterval: ({ state }) =>
        state.data?.items.some(
          ({ pdfStatus }) =>
            pdfStatus === "pending" || pdfStatus === "generating",
        )
          ? 3000
          : false,
    },
  );
  const invoices = data?.items ?? EMPTY_INVOICES;
  const dateFiltered = useMemo(
    () => filterInvoicesByDate(invoices, dateRange, new Date()),
    [invoices, dateRange],
  );
  const summaries = useMemo(
    () => summarizeInvoiceAmounts(dateFiltered),
    [dateFiltered],
  );

  const visibleInvoices = useMemo(() => {
    const query = debouncedSearch.trim().toLowerCase();
    const rows = dateFiltered.filter((invoice) => {
      if (status !== "all" && invoice.status !== status) return false;
      if (!query) return true;

      const clientName = (
        invoice.client?.companyName ??
        invoice.client?.contactName ??
        invoice.client?.email ??
        ""
      )
        .replace(/,+/g, " ")
        .toLowerCase();

      return (
        `inv-${invoice.number}`.includes(query) ||
        clientName.includes(query) ||
        String(invoice.amountCents).includes(query)
      );
    });

    function sortValue(invoice: ListedInvoice) {
      switch (sortBy) {
        case "number":
          return invoice.number;
        case "amount":
          return invoice.amountCents;
        case "issued":
          return new Date(invoice.createdAt).getTime();
        case "due":
          return invoice.dueDate ? Date.parse(invoice.dueDate) : 0;
      }
    }

    return rows.sort((a, b) => {
      const difference = sortValue(a) - sortValue(b);
      return sortDir === "asc" ? difference : -difference;
    });
  }, [dateFiltered, status, debouncedSearch, sortBy, sortDir]);

  const counts = {
    all: dateFiltered.length,
    draft: 0,
    sent: 0,
    paid: 0,
    overdue: 0,
  };
  for (const invoice of dateFiltered) counts[invoice.status]++;

  function exportCsv() {
    const blob = new Blob([formatInvoiceListCsv(visibleInvoices)], {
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
    toast.success("Invoice CSV export started.");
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
        totalCount={invoices.length}
        counts={counts}
        sortBy={sortBy}
        sortDir={sortDir}
        onSortByChange={toggleSort}
        onExportCSV={exportCsv}
        exportDisabled={isError || !visibleInvoices.length}
      >
        {children}
      </InvoiceToolbar>
      <InvoiceList
        key={JSON.stringify([status, debouncedSearch, dateRange])}
        statusFilter={status}
        rows={visibleInvoices}
        summaries={summaries}
        isLoading={isLoading}
        isError={isError}
        refetch={() => void refetch()}
        hasActiveFilters={hasActiveFilters || dateRange.preset !== "all"}
        sortBy={sortBy}
        sortDir={sortDir}
        onSortChange={toggleSort}
        canManage={userRole === "owner" || userRole === "admin"}
        onCreateClick={onCreateClick}
      />
    </>
  );
}
