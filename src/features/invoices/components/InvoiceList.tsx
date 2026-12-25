"use client";

import { useMemo, useState, useTransition, type ComponentProps } from "react";
import {
  AlertCircleIcon,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  FileText,
} from "lucide-react";
import { motion } from "motion/react";
import {
  AnimatedListItem,
  listContainerVariants,
} from "@/components/AnimatedListItem";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { bulkUpdateInvoiceStatus, deleteInvoices } from "../server/actions";
import { InvoiceRow } from "./InvoiceRow";
import { InvoiceCard } from "./InvoiceCard";
import { InvoiceTableSkeleton } from "./InvoiceTableSkeleton";
import { InvoiceBulkActionBar } from "./InvoiceBulkActionBar";
import { InvoiceFinancialSummary } from "./InvoiceFinancialSummary";
import { InvoicePreviewPanel } from "./InvoicePreviewPanel";
import type {
  InvoiceFilterStatus,
  InvoiceSortBy,
  InvoiceSortDir,
} from "../hooks/useInvoiceFilters";
import type { ListedInvoice } from "../lib/invoice-list";

function tableLayoutClass(view: "desktop" | "tablet"): string {
  if (view === "desktop") return "hidden lg:block";
  return "hidden md:block lg:hidden";
}

interface InvoiceListProps {
  statusFilter: InvoiceFilterStatus;
  hasActiveFilters: boolean;
  hasRowLimit: boolean;
  rows: ListedInvoice[];
  summaries: ComponentProps<typeof InvoiceFinancialSummary>["summaries"];
  isLoading: boolean;
  isError: boolean;
  refetch: () => void;
  sortBy: InvoiceSortBy;
  sortDir: InvoiceSortDir;
  onSortChange: (column: InvoiceSortBy) => void;
  canManage: boolean;
  onCreateClick?: () => void;
}

function EmptyTabState({
  status,
  hasActiveFilters,
  hasRowLimit,
  onCreateClick,
}: {
  status: InvoiceFilterStatus;
  hasActiveFilters: boolean;
  hasRowLimit: boolean;
  onCreateClick?: () => void;
}) {
  const copyMap: Record<
    InvoiceFilterStatus,
    { title: string; subtitle: string }
  > = {
    all: {
      title: "No invoices yet",
      subtitle:
        "Create your first invoice to start tracking billing and payments.",
    },
    draft: {
      title: "No draft invoices",
      subtitle:
        "Drafts let you prepare invoices before sending them to clients.",
    },
    sent: {
      title: "No sent invoices",
      subtitle: "Invoices appear here after you mark them as sent.",
    },
    paid: {
      title: "No paid invoices",
      subtitle: "Paid invoices are shown here once payments are settled.",
    },
    overdue: {
      title: "No overdue invoices",
      subtitle: "Great news - you currently have no overdue invoices.",
    },
  };

  const copy = hasActiveFilters
    ? {
        title: "No matching invoices",
        subtitle: hasRowLimit
          ? "No invoices in the latest 100 loaded match these filters. Change or clear the filters to see more."
          : "Change or clear the filters to see more invoices.",
      }
    : copyMap[status];

  return (
    <div className="flex min-h-[360px] flex-col items-center justify-center rounded-xl border border-(--inv-border) bg-[var(--inv-surface)] px-6 py-12 text-center shadow-sm">
      <div className="relative mb-6 flex h-24 w-24 items-center justify-center rounded-full border border-(--inv-border) bg-[var(--inv-surface-elevated)]">
        {/* Geometric Line Art Abstract */}
        <div className="absolute inset-2 rounded-full border border-[var(--inv-accent-primary)] opacity-20" />
        <div className="absolute inset-4 rounded-full border border-[var(--inv-accent-primary)] opacity-40" />
        <FileText
          className="h-8 w-8 text-(--inv-accent-primary)"
          strokeWidth={1.5}
        />
      </div>
      <h3 className="font-display text-xl font-bold tracking-tight text-[var(--inv-text-primary)]">
        {copy.title}
      </h3>
      <p className="font-data mt-3 max-w-sm text-[13px] leading-relaxed text-(--inv-text-secondary)">
        {copy.subtitle}
      </p>
      {(!hasActiveFilters || status === "draft") && onCreateClick && (
        <Button
          className="mt-8 h-10 rounded-full bg-[var(--inv-accent-primary)] px-6 font-medium tracking-wide text-white transition-all hover:scale-105 hover:bg-[var(--inv-accent-hover)] active:scale-95"
          onClick={onCreateClick}
        >
          Create Invoice
        </Button>
      )}
    </div>
  );
}

export function InvoiceList({
  statusFilter,
  hasActiveFilters,
  hasRowLimit,
  rows,
  summaries,
  isLoading,
  isError,
  refetch,
  sortBy,
  sortDir,
  onSortChange,
  canManage,
  onCreateClick,
}: InvoiceListProps) {
  const [selection, setSelectedIds] = useState<Set<string>>(new Set());
  const [isBulkPending, startBulkTransition] = useTransition();
  const [previewInvoiceId, setPreviewInvoiceId] = useState<string | null>(null);

  const sortedData = useMemo(
    () =>
      rows.map((invoice) => ({
        ...invoice,
        issuedDate: new Date(invoice.createdAt).toISOString(),
        clientCompanyName: invoice.client?.companyName ?? null,
        clientContactName: invoice.client?.contactName ?? null,
        clientEmail: invoice.client?.email ?? null,
      })),
    [rows],
  );

  const selectedIds = new Set(
    sortedData.filter(({ id }) => selection.has(id)).map(({ id }) => id),
  );

  const allSelected =
    sortedData.length > 0 && selectedIds.size === sortedData.length;
  const indeterminate =
    selectedIds.size > 0 && selectedIds.size < sortedData.length;

  const handleSelectAllChange = (checked: boolean) => {
    if (!checked) {
      setSelectedIds(new Set());
      return;
    }
    setSelectedIds(new Set(sortedData.map((inv) => inv.id)));
  };

  const handleRowSelectChange = (id: string, checked: boolean) => {
    const next = new Set(selectedIds);
    if (checked) next.add(id);
    else next.delete(id);
    setSelectedIds(next);
  };

  const selectedTotal = selectedIds.size;

  const renderSortHeader = (label: string, key: InvoiceSortBy) => {
    const active = sortBy === key;
    return (
      <button
        type="button"
        onClick={() => onSortChange?.(key)}
        className="group font-data inline-flex items-center gap-1 text-left text-[11px] tracking-[0.08em] uppercase transition-colors hover:text-[var(--inv-text-primary)]"
        aria-label={`Sort by ${label}`}
      >
        <span
          className={cn(
            active
              ? "font-bold text-(--inv-accent-primary)"
              : "text-(--inv-text-secondary)",
          )}
        >
          {label}
        </span>
        {active ? (
          sortDir === "asc" ? (
            <ArrowUp className="h-3 w-3 text-(--inv-accent-primary)" />
          ) : (
            <ArrowDown className="h-3 w-3 text-(--inv-accent-primary)" />
          )
        ) : (
          <ArrowUpDown className="h-3 w-3 text-[var(--inv-text-muted)] opacity-0 transition-opacity group-hover:opacity-50" />
        )}
      </button>
    );
  };

  if (isError) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-red-500/20 bg-red-500/5 p-4 text-sm text-red-600 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400">
        <AlertCircleIcon className="h-4 w-4 shrink-0" />
        <span className="font-medium">Failed to load invoices.</span>
        <Button
          variant="outline"
          size="sm"
          onClick={refetch}
          className="ml-auto border-red-500/30 text-red-600 hover:bg-red-500/10 dark:text-red-400"
        >
          Try again
        </Button>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="space-y-6">
        <InvoiceFinancialSummary loading />
        <div className="hidden md:block">
          <InvoiceTableSkeleton rows={5} />
        </div>
        <div className="grid gap-3 md:hidden">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="rounded-xl border border-(--inv-border) bg-[var(--inv-surface)] p-4"
            >
              <div className="space-y-3">
                <div className="flex justify-between">
                  <div className="space-y-2">
                    <Skeleton className="h-4 w-20 opacity-20" />
                    <Skeleton className="h-3 w-32 opacity-20" />
                  </div>
                  <Skeleton className="h-5 w-16 rounded-sm opacity-20" />
                </div>
                <div className="flex justify-between">
                  <Skeleton className="h-4 w-24 opacity-20" />
                  <Skeleton className="h-4 w-24 opacity-20" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const showEmpty = sortedData.length === 0;

  return (
    <div className="space-y-6">
      <InvoiceFinancialSummary
        summaries={summaries}
        hasRowLimit={hasRowLimit}
      />

      {canManage && (
        <InvoiceBulkActionBar
          selectedCount={selectedTotal}
          totalCount={sortedData.length}
          onSelectAll={() =>
            setSelectedIds(new Set(sortedData.map((inv) => inv.id)))
          }
          onClearSelection={() => setSelectedIds(new Set())}
          onMarkSent={() => {
            if (isBulkPending) return;
            startBulkTransition(async () => {
              const ids = Array.from(selectedIds);
              const res = await bulkUpdateInvoiceStatus({
                invoiceIds: ids,
                status: "sent",
              });
              if (res.success) {
                toast.success(
                  `Marked ${ids.length} ${ids.length === 1 ? "invoice" : "invoices"} as sent.`,
                );
                setSelectedIds(new Set());
                refetch();
              } else {
                toast.error("Could not mark all selected invoices as sent.");
                refetch();
              }
            });
          }}
          onDownload={() => {
            const ids = Array.from(selectedIds);
            ids.forEach((id, idx) => {
              const url = `/api/invoices/${id}/pdf`;
              setTimeout(() => {
                window.open(url, "_blank", "noopener,noreferrer");
              }, idx * 250);
            });
            toast.success(`Downloading ${ids.length} PDFs...`);
          }}
          onMarkPaid={() => {
            if (isBulkPending) return;
            startBulkTransition(async () => {
              const ids = Array.from(selectedIds);
              const res = await bulkUpdateInvoiceStatus({
                invoiceIds: ids,
                status: "paid",
              });
              if (res.success) {
                toast.success(`Marked ${ids.length} invoices as paid.`);
                setSelectedIds(new Set());
                refetch();
              } else {
                toast.error(res.error ?? "Failed to mark invoices as paid.");
                refetch();
              }
            });
          }}
          onDelete={() => {
            if (isBulkPending) return;
            startBulkTransition(async () => {
              const ids = Array.from(selectedIds);
              const res = await deleteInvoices(ids);
              if (res.success) {
                toast.success(`Deleted ${ids.length} invoices.`);
                setSelectedIds(new Set());
                refetch();
              } else {
                toast.error(res.error ?? "Failed to delete invoices.");
              }
            });
          }}
        />
      )}

      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.15, ease: "easeOut" }}
        className={cn(
          "overflow-hidden rounded-xl border border-(--inv-border) bg-[var(--inv-surface)] shadow-md",
          tableLayoutClass("desktop"),
        )}
      >
        {showEmpty ? (
          <EmptyTabState
            status={statusFilter}
            hasActiveFilters={hasActiveFilters}
            hasRowLimit={hasRowLimit}
            onCreateClick={onCreateClick}
          />
        ) : (
          <Table>
            <TableHeader className="border-b border-(--inv-border) bg-[var(--inv-surface-elevated)]">
              <TableRow className="border-0 hover:bg-transparent">
                <TableHead scope="col" className="w-[40px] pl-4">
                  {canManage && (
                    <Checkbox
                      checked={allSelected}
                      indeterminate={indeterminate}
                      onCheckedChange={handleSelectAllChange}
                      aria-label="Select all invoices"
                      className="border-(--inv-border) text-white data-[state=checked]:border-[var(--inv-accent-primary)] data-[state=checked]:bg-[var(--inv-accent-primary)]"
                    />
                  )}
                </TableHead>
                <TableHead scope="col" className="w-[140px]">
                  {renderSortHeader("Invoice #", "number")}
                </TableHead>
                <TableHead
                  scope="col"
                  className="font-data min-w-[180px] text-[11px] tracking-[0.08em] text-(--inv-text-secondary) uppercase"
                >
                  Client
                </TableHead>
                <TableHead scope="col">
                  {renderSortHeader("Issued", "issued")}
                </TableHead>
                <TableHead scope="col">
                  {renderSortHeader("Due", "due")}
                </TableHead>
                <TableHead scope="col" className="text-right">
                  {renderSortHeader("Amount", "amount")}
                </TableHead>
                <TableHead
                  scope="col"
                  className="font-data text-[11px] tracking-[0.08em] text-(--inv-text-secondary) uppercase"
                >
                  Status
                </TableHead>
                <TableHead
                  scope="col"
                  className="font-data text-right text-[11px] tracking-[0.08em] text-(--inv-text-secondary) uppercase"
                >
                  Actions
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sortedData.map((invoice) => (
                <InvoiceRow
                  key={invoice.id}
                  invoice={invoice}
                  canManage={canManage}
                  isSelected={selectedIds.has(invoice.id)}
                  onSelectChange={
                    canManage
                      ? (checked) => handleRowSelectChange(invoice.id, checked)
                      : undefined
                  }
                  onStatusUpdate={refetch}
                  onClickRow={() => setPreviewInvoiceId(invoice.id)}
                />
              ))}
            </TableBody>
          </Table>
        )}
      </motion.div>

      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.15, ease: "easeOut" }}
        className={cn(
          "overflow-hidden rounded-xl border border-(--inv-border) bg-[var(--inv-surface)] shadow-md",
          tableLayoutClass("tablet"),
        )}
      >
        {showEmpty ? (
          <EmptyTabState
            status={statusFilter}
            hasActiveFilters={hasActiveFilters}
            hasRowLimit={hasRowLimit}
            onCreateClick={onCreateClick}
          />
        ) : (
          <Table>
            <TableHeader className="border-b border-(--inv-border) bg-[var(--inv-surface-elevated)]">
              <TableRow className="border-0 hover:bg-transparent">
                <TableHead scope="col" className="w-[40px] pl-4">
                  {canManage && (
                    <Checkbox
                      checked={allSelected}
                      indeterminate={indeterminate}
                      onCheckedChange={handleSelectAllChange}
                      aria-label="Select all invoices"
                      className="border-(--inv-border) text-white data-[state=checked]:border-[var(--inv-accent-primary)] data-[state=checked]:bg-[var(--inv-accent-primary)]"
                    />
                  )}
                </TableHead>
                <TableHead scope="col" className="w-[140px]">
                  {renderSortHeader("Invoice #", "number")}
                </TableHead>
                <TableHead
                  scope="col"
                  className="font-data min-w-[180px] text-[11px] tracking-[0.08em] text-(--inv-text-secondary) uppercase"
                >
                  Client
                </TableHead>
                <TableHead scope="col">
                  {renderSortHeader("Due", "due")}
                </TableHead>
                <TableHead scope="col" className="text-right">
                  {renderSortHeader("Amount", "amount")}
                </TableHead>
                <TableHead
                  scope="col"
                  className="font-data text-[11px] tracking-[0.08em] text-(--inv-text-secondary) uppercase"
                >
                  Status
                </TableHead>
                <TableHead
                  scope="col"
                  className="font-data text-right text-[11px] tracking-[0.08em] text-(--inv-text-secondary) uppercase"
                >
                  Action
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sortedData.map((invoice) => (
                <InvoiceRow
                  key={`tablet-${invoice.id}`}
                  invoice={invoice}
                  canManage={canManage}
                  isSelected={selectedIds.has(invoice.id)}
                  onSelectChange={
                    canManage
                      ? (checked) => handleRowSelectChange(invoice.id, checked)
                      : undefined
                  }
                  onStatusUpdate={refetch}
                  onClickRow={() => setPreviewInvoiceId(invoice.id)}
                />
              ))}
            </TableBody>
          </Table>
        )}
      </motion.div>

      <motion.div
        variants={listContainerVariants}
        initial="hidden"
        animate="show"
        className="grid gap-3 md:hidden"
      >
        {showEmpty ? (
          <EmptyTabState
            status={statusFilter}
            hasActiveFilters={hasActiveFilters}
            hasRowLimit={hasRowLimit}
            onCreateClick={onCreateClick}
          />
        ) : (
          sortedData.map((invoice) => (
            <AnimatedListItem key={invoice.id}>
              <InvoiceCard
                invoice={invoice}
                canManage={canManage}
                onStatusUpdate={refetch}
              />
            </AnimatedListItem>
          ))
        )}
      </motion.div>

      <InvoicePreviewPanel
        invoiceId={previewInvoiceId}
        onClose={() => setPreviewInvoiceId(null)}
      />
    </div>
  );
}
