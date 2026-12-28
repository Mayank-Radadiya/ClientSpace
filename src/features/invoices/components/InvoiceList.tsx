"use client";

import { useMemo, useState, useTransition, type ComponentProps } from "react";
import { FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { QueryError } from "@/components/global/QueryError";
import { DeleteInvoicesDialog } from "./DeleteInvoicesDialog";
import { invoiceArchive } from "../lib/invoice-download";
import { canTransition } from "../schemas";
import { bulkUpdateInvoiceStatus } from "../server/actions";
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
  onCreateClick,
}: {
  status: InvoiceFilterStatus;
  hasActiveFilters: boolean;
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
        subtitle: "Change or clear the filters to see more invoices.",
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

  const selected = rows.filter((row) => selectedIds.has(row.id));
  const [deleting, setDeleting] = useState<ListedInvoice[]>([]);
  const [feedback, setFeedback] = useState("");
  function update(status: "paid" | "sent") {
    if (isBulkPending) return;
    startBulkTransition(async () => {
      try {
        const { updatedIds, failed, error } = await bulkUpdateInvoiceStatus({
          invoiceIds: [...selectedIds],
          status,
        });
        if (error) {
          setFeedback(error);
          return;
        }
        const committed = selected
          .filter((row) => updatedIds.includes(row.id))
          .map((row) => "INV-" + row.number);
        setFeedback(
          [
            committed.length
              ? "Marked " + committed.join(", ") + " as " + status + "."
              : "",
            ...failed.map(
              (row) =>
                (row.number ? "INV-" + row.number : "Invoice") +
                " — " +
                row.reason,
            ),
          ].join(" "),
        );
        setSelectedIds(new Set(failed.map((row) => row.id)));
        onRefresh();
      } catch {
        setFeedback("Could not confirm updates. Refresh before retrying.");
        onRefresh();
      }
    });
  }
  function download() {
    if (isBulkPending) return;
    startBulkTransition(async () => {
      try {
        const { failed, zip, count } = await invoiceArchive(selected);
        if (zip) {
          const link = document.createElement("a");
          const url = URL.createObjectURL(
            new Blob([new Uint8Array(zip)], { type: "application/zip" }),
          );
          link.href = url;
          link.download = "invoices.zip";
          document.body.append(link);
          link.click();
          link.remove();
          setTimeout(() => URL.revokeObjectURL(url), 60000);
        }
        setFeedback(
          [
            zip
              ? "Prepared a ZIP with " + count + " PDFs."
              : "No PDFs available.",
            ...failed.map((row) => "INV-" + row.number + " — " + row.reason),
          ].join(" "),
        );
        setSelectedIds(new Set(failed.map((row) => row.id)));
      } catch {
        setFeedback("Could not prepare the download. Please try again.");
      }
    });
  }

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
          selectedCount={selected.length}
          pending={isBulkPending}
          sendCount={
            selected.filter((row) => canTransition(row.status, "sent")).length
          }
          payCount={
            selected.filter((row) => canTransition(row.status, "paid")).length
          }
          totalCount={sortedData.length}
          onSelectAll={() => handleSelectAllChange(true)}
          onClearSelection={() => handleSelectAllChange(false)}
          onMarkSent={() => update("sent")}
          onDownload={download}
          onMarkPaid={() => update("paid")}
          onDelete={() => setDeleting(selected)}
        />
      )}
      {deleting.length > 0 && (
        <DeleteInvoicesDialog
          rows={deleting}
          onClose={() => setDeleting([])}
          onDeleted={() => {
            setSelectedIds(
              new Set(
                [...selectedIds].filter(
                  (id) => !deleting.some((row) => row.id === id),
                ),
              ),
            );
            setDeleting([]);
            setFeedback("");
            onRefresh();
          }}
        />
      )}
      {feedback && (
        <p role="status" className="text-sm wrap-anywhere">
          {feedback}
        </p>
      )}

      {showEmpty ? (
        <EmptyTabState
          status={statusFilter}
          hasActiveFilters={hasActiveFilters}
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
            onDelete={(id) => setDeleting(rows.filter((row) => row.id === id))}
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

      <InvoiceFinancialSummary summaries={summaries} />

      <InvoicePreviewPanel
        invoiceId={previewInvoiceId}
        onClose={() => setPreviewInvoiceId(null)}
      />
    </div>
  );
}
