"use client";

import Link from "next/link";
import {
  ChevronLeft,
  ChevronRight,
  Clock3,
  Pencil,
  ReceiptText,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { RouterOutputs } from "@/trpc/client";
import { MAX_INVOICE_LINE_ITEMS } from "@/features/invoices/schemas";

type EntryPage = RouterOutputs["timeTracking"]["listEntries"];
export type TimeEntry = EntryPage["entries"][number];

const dateFormat = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

export function showMinutes(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return hours
    ? `${hours}h${remainder ? ` ${remainder}m` : ""}`
    : `${remainder}m`;
}

export function showMoney(amountCents: number, currency: string) {
  return new Intl.NumberFormat("en", {
    style: "currency",
    currency,
    currencyDisplay: "code",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amountCents / 100);
}

export function TimeLoadError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-3 p-4"
      role="alert"
    >
      <p className="text-sm">{message}</p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}

export function TimeEntryRows({
  data,
  isPending,
  error,
  retry,
  page,
  pageSize,
  setPage,
  hasFilters,
  clearFilters,
  onLog,
  canBill,
  selected,
  toggleSelected,
  onEdit,
  onDelete,
}: {
  data?: EntryPage;
  isPending: boolean;
  error?: string;
  retry: () => void;
  page: number;
  pageSize: number;
  setPage: (value: number) => void;
  hasFilters: boolean;
  clearFilters: () => void;
  onLog: () => void;
  canBill: boolean;
  selected: TimeEntry[];
  toggleSelected: (entry: TimeEntry) => void;
  onEdit: (entry: TimeEntry) => void;
  onDelete: (entry: TimeEntry) => void;
}) {
  if (error) return <TimeLoadError message={error} onRetry={retry} />;
  if (isPending) {
    return (
      <div
        className="divide-border divide-y"
        role="status"
        aria-label="Loading time entries"
      >
        {[0, 1, 2].map((row) => (
          <div
            key={row}
            className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 px-4 py-3 sm:px-5"
          >
            <Skeleton className="h-5 w-3/4 motion-reduce:animate-none" />
            <Skeleton className="h-5 w-14 motion-reduce:animate-none" />
            <Skeleton className="h-4 w-1/2 motion-reduce:animate-none" />
            <Skeleton className="h-4 w-12 motion-reduce:animate-none" />
            <Skeleton className="col-span-2 h-6 w-32 motion-reduce:animate-none" />
          </div>
        ))}
      </div>
    );
  }
  if (!data?.entries.length) {
    return (
      <div className="flex flex-col items-start gap-2 px-4 py-8 sm:px-6">
        <span className="bg-muted text-muted-foreground inline-flex size-9 items-center justify-center rounded-lg">
          <Clock3 className="size-4" aria-hidden="true" />
        </span>
        <p className="font-medium">
          {hasFilters ? "No matching entries" : "No time logged yet"}
        </p>
        <p className="text-muted-foreground text-sm">
          {hasFilters
            ? "Try a different project, date range or billing filter."
            : "Log your first entry to start tracking project time."}
        </p>
        <Button
          variant="outline"
          size="sm"
          onClick={hasFilters ? clearFilters : onLog}
          className="mt-1"
        >
          {hasFilters ? "Clear filters" : "Log time"}
        </Button>
      </div>
    );
  }

  const pages = Math.ceil(data.totalCount / pageSize);
  return (
    <>
      <ul className="divide-border divide-y" aria-label="Time entries">
        {data.entries.map((entry) => {
          const isSelected = selected.some(({ id }) => id === entry.id);
          return (
            <li
              key={entry.id}
              data-selected={isSelected || undefined}
              className="data-[selected=true]:bg-accent-blue-soft grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 px-4 py-3 sm:px-5"
            >
              <div className="flex min-w-0 items-start gap-2.5">
                {canBill && entry.billable && !entry.billedInvoiceId && (
                  <label className="flex size-5 shrink-0 cursor-pointer items-center justify-center has-disabled:cursor-not-allowed pointer-coarse:size-11">
                    <input
                      type="checkbox"
                      className="accent-primary focus-visible:outline-ring size-4 focus-visible:outline-2 focus-visible:outline-offset-2"
                      aria-label={`Select ${entry.description} on ${entry.entryDate} in ${entry.currency}`}
                      disabled={entry.amountCents <= 0}
                      checked={entry.amountCents > 0 && isSelected}
                      onChange={() => toggleSelected(entry)}
                    />
                  </label>
                )}
                <div className="min-w-0">
                  <p className="font-medium break-words">{entry.description}</p>
                  <p className="text-muted-foreground mt-0.5 text-xs break-words">
                    {entry.projectName}
                    {entry.milestoneName ? ` · ${entry.milestoneName}` : ""}
                  </p>
                </div>
              </div>
              <div className="text-right text-sm whitespace-nowrap tabular-nums">
                <p className="font-medium">
                  {showMinutes(entry.durationMinutes)}
                </p>
                {entry.billable && (
                  <p className="text-muted-foreground mt-0.5 text-xs">
                    {showMoney(entry.amountCents, entry.currency)}
                  </p>
                )}
              </div>
              <div className="text-muted-foreground flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs tabular-nums">
                <time dateTime={entry.entryDate}>
                  {dateFormat.format(new Date(entry.entryDate + "T00:00:00Z"))}
                </time>
                {entry.billedInvoiceId ? (
                  canBill ? (
                    <Link
                      href={`/invoices/${entry.billedInvoiceId}`}
                      className="text-link focus-visible:outline-ring inline-flex items-center rounded-sm underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 pointer-coarse:min-h-11"
                    >
                      <Badge variant="success">Invoiced</Badge>
                    </Link>
                  ) : (
                    <Badge variant="success">Invoiced</Badge>
                  )
                ) : (
                  <Badge variant={entry.billable ? "warning" : "secondary"} dot>
                    {entry.billable ? "Unbilled" : "Non-billable"}
                  </Badge>
                )}
                {canBill &&
                  entry.billable &&
                  !entry.billedInvoiceId &&
                  entry.amountCents <= 0 && (
                    <span>Adjust rate or duration to invoice this entry.</span>
                  )}
              </div>
              {!entry.billedInvoiceId && (
                <div className="flex justify-end gap-1">
                  <Button
                    aria-label={`Edit ${entry.description}`}
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => onEdit(entry)}
                  >
                    <Pencil />
                  </Button>
                  <Button
                    aria-label={`Delete ${entry.description}`}
                    variant="ghost"
                    size="icon-sm"
                    className="hover:bg-danger-soft hover:text-danger"
                    onClick={() => onDelete(entry)}
                  >
                    <Trash2 />
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {pages > 1 && (
        <nav
          aria-label="Time entry pages"
          className="border-border flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3 text-sm tabular-nums"
        >
          <p className="text-muted-foreground">
            Page {page} of {pages}
          </p>
          <div className="flex gap-1.5">
            <Button
              variant="outline"
              size="icon-sm"
              aria-label="Previous page"
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
            >
              <ChevronLeft />
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              aria-label="Next page"
              disabled={page >= pages}
              onClick={() => setPage(page + 1)}
            >
              <ChevronRight />
            </Button>
          </div>
        </nav>
      )}
    </>
  );
}

export function InvoiceSelection({
  selected,
  onClear,
  convert,
  isPending,
}: {
  selected: TimeEntry[];
  onClear: () => void;
  convert: (projectId: string, entryIds: string[]) => void;
  isPending: boolean;
}) {
  if (selected.length === 0) return null;
  const groups = Map.groupBy(
    selected,
    (entry) => entry.projectId + "/" + entry.currency,
  );
  return (
    <section
      aria-label="Selected billable time"
      className="bg-card text-card-foreground rounded-(--radius-panel) border px-4 py-3 shadow-(--shadow-panel)"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <span className="bg-accent-blue-soft text-accent-blue inline-flex size-7 items-center justify-center rounded-md">
            <ReceiptText className="size-4" aria-hidden="true" />
          </span>
          Selected billable time
        </h2>
        <Button
          variant="ghost"
          size="sm"
          onClick={onClear}
          disabled={isPending}
        >
          Clear selection
        </Button>
      </div>
      <ul className="divide-border divide-y">
        {Array.from(groups, ([key, entries]) => {
          const first = entries[0]!;
          const amount = entries.reduce(
            (sum, entry) => sum + entry.amountCents,
            0,
          );
          return (
            <li
              key={key}
              className="flex flex-wrap items-center justify-between gap-2 py-3"
            >
              <div className="min-w-0 break-words">
                <p className="text-sm font-medium">
                  {first.projectName} · {first.currency}
                </p>
                <p className="text-muted-foreground text-xs tabular-nums">
                  {entries.length} {entries.length === 1 ? "entry" : "entries"}{" "}
                  · {showMoney(amount, first.currency)}
                </p>
              </div>
              <Button
                size="sm"
                disabled={
                  isPending ||
                  entries.length > MAX_INVOICE_LINE_ITEMS ||
                  entries.some((entry) => entry.amountCents <= 0)
                }
                onClick={() =>
                  convert(
                    first.projectId,
                    entries.map(({ id }) => id),
                  )
                }
              >
                <ReceiptText /> Convert to draft invoice
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
