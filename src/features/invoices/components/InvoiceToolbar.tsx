"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { Calendar, Check, ChevronDown, Download, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type {
  InvoiceFilterStatus,
  InvoiceSortBy,
  InvoiceSortDir,
} from "../hooks/useInvoiceFilters";
import {
  customInvoiceRangeSchema,
  invoiceDateRanges,
  type InvoiceDateRange,
} from "../lib/invoice-list";
import { INVOICE_STATUSES, STATUS_LABELS } from "../schemas";

const DATE_OPTIONS = ["all", "week", "month", "quarter", "custom"] as const;
const SORT_LABELS = {
  number: "Number",
  issued: "Created",
  due: "Due date",
  amount: "Amount",
} satisfies Record<InvoiceSortBy, string>;

interface InvoiceToolbarProps {
  search: string;
  onSearchChange: (value: string) => void;
  status: InvoiceFilterStatus;
  onStatusChange: (value: InvoiceFilterStatus) => void;
  dateRange: InvoiceDateRange;
  onDateRangeChange: (range: InvoiceDateRange) => void;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
  totalCount: number;
  hasRowLimit: boolean;
  counts: Record<InvoiceFilterStatus, number>;
  sortBy: InvoiceSortBy;
  sortDir: InvoiceSortDir;
  onSortByChange: (value: InvoiceSortBy) => void;
  onExportCSV: () => void;
  exportDisabled: boolean;
  children?: ReactNode;
}

export function InvoiceToolbar({
  search,
  onSearchChange,
  status,
  onStatusChange,
  dateRange,
  onDateRangeChange,
  hasActiveFilters,
  onResetFilters,
  totalCount,
  hasRowLimit,
  counts,
  sortBy,
  sortDir,
  onSortByChange,
  onExportCSV,
  exportDisabled,
  children,
}: InvoiceToolbarProps) {
  const [showCustom, setShowCustom] = useState(false);
  const [dateError, setDateError] = useState(false);

  function applyCustomRange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const result = customInvoiceRangeSchema.safeParse({
      from: values.get("from"),
      to: values.get("to"),
    });
    if (!result.success) {
      setDateError(true);
      return;
    }
    onDateRangeChange({ preset: "custom", ...result.data });
    setShowCustom(false);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-[var(--inv-text-primary)]">
            Invoices
          </h1>
          <p className="mt-1 text-sm text-(--inv-text-muted) tabular-nums">
            {hasRowLimit
              ? "Showing the latest 100 loaded invoices"
              : `${totalCount} ${totalCount === 1 ? "invoice" : "invoices"}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            onClick={onExportCSV}
            disabled={exportDisabled}
          >
            <Download className="h-4 w-4" />
            {hasRowLimit ? "Export filtered rows as CSV" : "Export CSV"}
          </Button>
          {children}
        </div>
      </div>

      {hasRowLimit && (
        <p className="text-sm text-(--inv-text-secondary)">
          Filters and CSV export apply to the latest 100 loaded invoices.
        </p>
      )}

      <div className="flex flex-wrap gap-1 overflow-hidden rounded-lg border border-(--inv-border) bg-[var(--inv-surface)] p-1">
        {(["all", ...INVOICE_STATUSES] as const).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => onStatusChange(key)}
            aria-pressed={status === key}
            className={cn(
              "focus-visible:ring-ring flex items-center gap-2 rounded-md px-3 py-1.5 text-sm focus-visible:ring-2 focus-visible:outline-none",
              status === key
                ? "bg-[var(--inv-accent-primary)] text-white dark:text-[var(--inv-surface)]"
                : "text-(--inv-text-secondary) hover:bg-[var(--inv-surface-elevated)]",
            )}
          >
            {key === "all" ? "All" : STATUS_LABELS[key]}
            <span className="text-xs tabular-nums">{counts[key]}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-36 flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-(--inv-text-muted)" />
          <Input
            type="search"
            aria-label="Search invoices"
            placeholder="Search invoices…"
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
            className="pl-9"
          />
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              aria-label={`Created date: ${invoiceDateRanges[dateRange.preset]}`}
            >
              <Calendar className="h-4 w-4" />
              {invoiceDateRanges[dateRange.preset]}
              <ChevronDown className="h-3 w-3" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {DATE_OPTIONS.map((preset) => (
              <DropdownMenuItem
                key={preset}
                onClick={() => {
                  setDateError(false);
                  setShowCustom(preset === "custom");
                  if (preset !== "custom") onDateRangeChange({ preset });
                }}
              >
                {invoiceDateRanges[preset]}
                {dateRange.preset === preset && (
                  <Check className="ml-auto h-4 w-4" />
                )}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline">
              Sort by {SORT_LABELS[sortBy].toLowerCase()}
              {sortDir === "asc" ? " ↑" : " ↓"}
              <ChevronDown className="h-3 w-3" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {(["number", "issued", "due", "amount"] as const).map((key) => (
              <DropdownMenuItem key={key} onClick={() => onSortByChange(key)}>
                {SORT_LABELS[key]}
                {sortBy === key && <Check className="ml-auto h-4 w-4" />}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        {hasActiveFilters && (
          <Button
            variant="ghost"
            onClick={() => {
              setShowCustom(false);
              onResetFilters();
            }}
          >
            Clear filters
          </Button>
        )}
      </div>

      {dateRange.preset === "custom" && !showCustom && (
        <p className="text-sm text-(--inv-text-secondary) tabular-nums">
          Created {dateRange.from} through {dateRange.to}
        </p>
      )}

      {showCustom && (
        <form
          onSubmit={applyCustomRange}
          className="space-y-2 rounded-lg border border-(--inv-border) bg-[var(--inv-surface)] p-3"
        >
          <div className="flex flex-wrap items-end gap-3">
            <label className="space-y-1 text-sm">
              <span>Created from</span>
              <Input
                name="from"
                type="date"
                required
                defaultValue={
                  dateRange.preset === "custom" ? dateRange.from : undefined
                }
              />
            </label>
            <label className="space-y-1 text-sm">
              <span>Created through</span>
              <Input
                name="to"
                type="date"
                required
                defaultValue={
                  dateRange.preset === "custom" ? dateRange.to : undefined
                }
              />
            </label>
            <div className="flex gap-2">
              <Button type="submit">Apply dates</Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setShowCustom(false)}
              >
                Cancel
              </Button>
            </div>
          </div>
          {dateError && (
            <p role="alert" className="text-destructive text-sm">
              Enter valid dates in chronological order.
            </p>
          )}
        </form>
      )}
    </div>
  );
}
