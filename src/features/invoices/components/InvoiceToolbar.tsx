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
import { STATUS_LABELS } from "../schemas";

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
  totalCount: number | null;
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
          <h1 className="text-2xl font-semibold tracking-tight">Invoices</h1>
          <p className="text-muted-foreground mt-1 text-sm tabular-nums">
            {totalCount === null
              ? "Track client billing and payments."
              : hasRowLimit
                ? "Showing the latest 100 loaded invoices"
                : `${totalCount} ${totalCount === 1 ? "invoice" : "invoices"}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            onClick={onExportCSV}
            disabled={exportDisabled}
            className="pointer-coarse:min-h-11 pointer-coarse:min-w-11"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </Button>
          {children}
        </div>
      </div>

      {hasRowLimit && (
        <p className="text-muted-foreground text-sm">
          Filters and CSV export apply to the latest 100 loaded invoices.
        </p>
      )}

      {totalCount !== null && (
        <>
          <div
            role="group"
            aria-label="Invoice status"
            className="bg-muted inline-flex max-w-full flex-wrap gap-0.5 rounded-lg border p-0.5"
          >
            {(["all", "draft", "sent", "overdue", "paid"] as const).map(
              (key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => onStatusChange(key)}
                  aria-pressed={status === key}
                  className={cn(
                    "focus-visible:outline-ring flex cursor-pointer items-center gap-1 rounded-md border border-transparent px-1.5 py-1.5 text-xs font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 motion-safe:transition-transform motion-safe:duration-(--duration-fast) motion-safe:ease-(--ease-out-quart) motion-safe:active:scale-[0.985] sm:px-2.5 sm:text-sm pointer-coarse:min-h-11 pointer-coarse:min-w-11",
                    status === key
                      ? "bg-card text-foreground border-border shadow-(--shadow-control)"
                      : "text-muted-foreground hover:bg-accent-blue-soft hover:text-foreground",
                  )}
                >
                  {key === "all" ? "All" : STATUS_LABELS[key]}
                  <span className="text-muted-foreground text-xs tabular-nums">
                    {counts[key]}
                  </span>
                </button>
              ),
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 z-10 h-4 w-4 -translate-y-1/2" />
              <Input
                nativeInput
                type="search"
                aria-label="Search invoices"
                placeholder="Search invoices…"
                value={search}
                onChange={(event) => onSearchChange(event.target.value)}
                className="bg-card pl-5 pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:[&_input]:min-h-11"
              />
            </div>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  className="border-dashed pointer-coarse:min-h-11 pointer-coarse:min-w-11"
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
                <Button
                  variant="outline"
                  className="border-dashed pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                >
                  Sort by {SORT_LABELS[sortBy].toLowerCase()}
                  {sortDir === "asc" ? " ↑" : " ↓"}
                  <ChevronDown className="h-3 w-3" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {(["number", "issued", "due", "amount"] as const).map((key) => (
                  <DropdownMenuItem
                    key={key}
                    onClick={() => onSortByChange(key)}
                  >
                    {SORT_LABELS[key]}
                    {sortBy === key && <Check className="ml-auto h-4 w-4" />}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            {hasActiveFilters && (
              <Button
                variant="ghost"
                className="pointer-coarse:min-h-11 pointer-coarse:min-w-11"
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
            <p className="text-muted-foreground text-sm tabular-nums">
              Created {dateRange.from} through {dateRange.to}
            </p>
          )}

          {showCustom && (
            <form
              onSubmit={applyCustomRange}
              className="bg-card space-y-2 rounded-lg border p-3"
            >
              <div className="flex flex-wrap items-end gap-3">
                <label className="space-y-1 text-sm">
                  <span>Created from</span>
                  <Input
                    nativeInput
                    name="from"
                    type="date"
                    className="pointer-coarse:[&_input]:min-h-11"
                    required
                    defaultValue={
                      dateRange.preset === "custom" ? dateRange.from : undefined
                    }
                  />
                </label>
                <label className="space-y-1 text-sm">
                  <span>Created through</span>
                  <Input
                    nativeInput
                    name="to"
                    type="date"
                    className="pointer-coarse:[&_input]:min-h-11"
                    required
                    defaultValue={
                      dateRange.preset === "custom" ? dateRange.to : undefined
                    }
                  />
                </label>
                <div className="flex gap-2">
                  <Button
                    type="submit"
                    className="pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                  >
                    Apply dates
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="pointer-coarse:min-h-11 pointer-coarse:min-w-11"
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
        </>
      )}
    </div>
  );
}
