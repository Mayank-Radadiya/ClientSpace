"use client";

import { useMemo, useState, useTransition, type ComponentProps } from "react";
import { FileText } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { QueryError } from "@/components/global/QueryError";
import { bulkUpdateInvoiceStatus, deleteInvoices } from "../server/actions";
import { InvoiceListTable } from "./InvoiceListTable";
import { InvoiceCard } from "./InvoiceCard";
import { InvoiceBulkActionBar } from "./InvoiceBulkActionBar";
import { InvoiceFinancialSummary } from "./InvoiceFinancialSummary";
import { InvoicePreviewPanel } from "./InvoicePreviewPanel";
import type {
  InvoiceFilterStatus,
  InvoiceSortBy,
  InvoiceSortDir,
} from "../hooks/useInvoiceFilters";
import type { ListedInvoice } from "../lib/invoice-list";
import { useDuplicateInvoice } from "../hooks/useDuplicateInvoice";

interface InvoiceListProps {
  statusFilter: InvoiceFilterStatus;
  hasActiveFilters: boolean;
  hasRowLimit: boolean;
  rows: ListedInvoice[];
  projectNames?: ReadonlyMap<string, string>;
  summaries: ComponentProps<typeof InvoiceFinancialSummary>["summaries"];
  isError: boolean;
  onRefresh: () => void;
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
      subtitle: "There are no overdue invoices in the loaded list.",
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
    <div className="bg-card flex min-h-48 flex-col items-center justify-center rounded-xl border px-5 py-8 text-center">
      <span className="bg-muted text-muted-foreground mb-3 grid size-9 place-items-center rounded-lg border">
        <FileText aria-hidden="true" className="size-4" />
      </span>
      <h2 className="text-base font-semibold">{copy.title}</h2>
      <p className="text-muted-foreground mt-1 max-w-sm text-sm">
        {copy.subtitle}
      </p>
      {(!hasActiveFilters || status === "draft") && onCreateClick && (
        <Button className="mt-4" onClick={onCreateClick}>
          New invoice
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
  projectNames,
  summaries,
  isError,
  onRefresh,
  sortBy,
  sortDir,
  onSortChange,
  canManage,
  onCreateClick,
}: InvoiceListProps) {
  const [selection, setSelectedIds] = useState<Set<string>>(new Set());
  const [isBulkPending, startBulkTransition] = useTransition();
  const [isRetrying, startRetry] = useTransition();
  const [previewInvoiceId, setPreviewInvoiceId] = useState<string | null>(null);
  const { duplicate, pendingIds } = useDuplicateInvoice();

  const sortedData = useMemo(
    () =>
      rows.map((invoice) => ({
        ...invoice,
        issuedDate: new Date(invoice.createdAt).toISOString(),
        clientCompanyName: invoice.client?.companyName ?? null,
        clientContactName: invoice.client?.contactName ?? null,
        clientEmail: invoice.client?.email ?? null,
        projectName: invoice.projectId
          ? projectNames?.get(invoice.projectId)
          : undefined,
      })),
    [rows, projectNames],
  );

  const selectedIds = new Set(
    sortedData.filter(({ id }) => selection.has(id)).map(({ id }) => id),
  );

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

  if (isError) {
    return (
      <QueryError
        className="bg-card rounded-xl border p-4"
        message="Failed to load invoices."
        onRetry={() => startRetry(onRefresh)}
        isRetrying={isRetrying}
      />
    );
  }

  const showEmpty = sortedData.length === 0;
  return (
    <div className="space-y-4">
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
                onRefresh();
              } else {
                toast.error("Could not mark all selected invoices as sent.");
                onRefresh();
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
                onRefresh();
              } else {
                toast.error(res.error ?? "Failed to mark invoices as paid.");
                onRefresh();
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
                onRefresh();
              } else {
                toast.error(res.error ?? "Failed to delete invoices.");
              }
            });
          }}
        />
      )}

      {showEmpty ? (
        <EmptyTabState
          status={statusFilter}
          hasActiveFilters={hasActiveFilters}
          hasRowLimit={hasRowLimit}
          onCreateClick={onCreateClick}
        />
      ) : (
        <>
          <InvoiceListTable
            rows={sortedData}
            canManage={canManage}
            selectedIds={selectedIds}
            pendingIds={pendingIds}
            sortBy={sortBy}
            sortDir={sortDir}
            onSortChange={onSortChange}
            onSelectAll={handleSelectAllChange}
            onSelectRow={handleRowSelectChange}
            onDuplicate={(id) => void duplicate(id)}
            onRefresh={onRefresh}
            onPreview={setPreviewInvoiceId}
          />
          <div className="grid gap-3 md:hidden">
            {sortedData.map((invoice) => (
              <InvoiceCard
                key={invoice.id}
                invoice={invoice}
                canManage={canManage}
                onDuplicate={() => void duplicate(invoice.id)}
                isDuplicatePending={pendingIds.has(invoice.id)}
                onStatusUpdate={onRefresh}
              />
            ))}
          </div>
        </>
      )}

      <InvoiceFinancialSummary
        summaries={summaries}
        hasRowLimit={hasRowLimit}
      />

      <InvoicePreviewPanel
        invoiceId={previewInvoiceId}
        onClose={() => setPreviewInvoiceId(null)}
      />
    </div>
  );
}
