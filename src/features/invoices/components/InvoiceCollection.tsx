"use client";

import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { useInvoiceFilters } from "../hooks/useInvoiceFilters";
import { useInvoicePdfPolling } from "../hooks/useInvoicePdfPolling";
import { getInvoicePdfState } from "../lib/invoice-pdf-state";
import {
  filterInvoicesByDate,
  formatInvoiceListCsv,
  summarizeInvoiceAmounts,
  type InvoiceDateRange,
  type ListedInvoice,
} from "../lib/invoice-list";
import { InvoiceList } from "./InvoiceList";
import { InvoiceToolbar } from "./InvoiceToolbar";

const INVOICE_LIST_LIMIT = 100;
const EMPTY_INVOICES: ListedInvoice[] = [];

export function InvoiceCollection({
  invoices: snapshot,
  userRole,
  onCreateClick,
  projectNames,
  children,
}: {
  invoices: ListedInvoice[] | null;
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
  const { refresh } = useRouter();
  const invoices = snapshot ?? EMPTY_INVOICES;
  useInvoicePdfPolling(
    invoices.some(
      ({ status, pdfStatus }) =>
        getInvoicePdfState(status, pdfStatus) === "preparing",
    ),
    refresh,
  );
  const hasRowLimit = invoices.length >= INVOICE_LIST_LIMIT;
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
        `#${invoice.number}`.includes(query) ||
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
        totalCount={snapshot === null ? null : invoices.length}
        hasRowLimit={hasRowLimit}
        counts={counts}
        sortBy={sortBy}
        sortDir={sortDir}
        onSortByChange={toggleSort}
        onExportCSV={exportCsv}
        exportDisabled={!visibleInvoices.length}
      >
        {children}
      </InvoiceToolbar>
      <InvoiceList
        key={JSON.stringify([status, debouncedSearch, dateRange])}
        statusFilter={status}
        hasRowLimit={hasRowLimit}
        rows={visibleInvoices}
        projectNames={projectNames}
        summaries={summaries}
        isError={snapshot === null}
        onRefresh={refresh}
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
