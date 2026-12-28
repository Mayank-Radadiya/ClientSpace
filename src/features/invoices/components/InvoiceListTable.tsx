"use client";

import type { ComponentProps } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import type { InvoiceSortBy, InvoiceSortDir } from "../hooks/useInvoiceFilters";
import { InvoiceRow } from "./InvoiceRow";

interface InvoiceListTableProps {
  rows: Array<ComponentProps<typeof InvoiceRow>["invoice"]>;
  canManage: boolean;
  selectedIds: ReadonlySet<string>;
  pendingIds: ReadonlySet<string>;
  sortBy: InvoiceSortBy;
  sortDir: InvoiceSortDir;
  onSortChange: (column: InvoiceSortBy) => void;
  onSelectAll: (checked: boolean) => void;
  onSelectRow: (id: string, checked: boolean) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onRefresh: () => void;
  onPreview: (id: string) => void;
}

export function InvoiceListTable({
  rows,
  canManage,
  selectedIds,
  pendingIds,
  sortBy,
  sortDir,
  onSortChange,
  onSelectAll,
  onSelectRow,
  onDuplicate,
  onDelete,
  onRefresh,
  onPreview,
}: InvoiceListTableProps) {
  const allSelected = rows.length > 0 && selectedIds.size === rows.length;
  const indeterminate = selectedIds.size > 0 && selectedIds.size < rows.length;

  const renderSortHeader = (label: string, key: InvoiceSortBy) => {
    const active = sortBy === key;
    return (
      <button
        type="button"
        onClick={() => onSortChange(key)}
        className={cn(
          "focus-visible:outline-ring hover:text-foreground active:text-link inline-flex cursor-pointer items-center gap-1 rounded-sm text-left text-xs focus-visible:outline-2 focus-visible:outline-offset-2 pointer-coarse:min-h-11 pointer-coarse:min-w-11",
          active ? "text-foreground font-semibold" : "text-muted-foreground",
        )}
        aria-label={`Sort by ${label}`}
      >
        <span>{label}</span>
        {active ? (
          sortDir === "asc" ? (
            <ArrowUp className="size-3" />
          ) : (
            <ArrowDown className="size-3" />
          )
        ) : (
          <ArrowUpDown className="size-3" />
        )}
      </button>
    );
  };

  const ariaSort = (column: InvoiceSortBy) =>
    sortBy === column
      ? sortDir === "asc"
        ? "ascending"
        : "descending"
      : undefined;

  return (
    <div className="bg-card hidden overflow-hidden rounded-xl border md:block">
      <Table aria-label="Invoices">
        <TableHeader>
          <TableRow>
            {canManage && (
              <TableHead
                scope="col"
                className="pl-4 pointer-coarse:min-w-11 pointer-coarse:pl-3.5"
              >
                <Checkbox
                  checked={allSelected}
                  indeterminate={indeterminate}
                  onCheckedChange={onSelectAll}
                  aria-label="Select all invoices"
                  title="Select this page"
                />
              </TableHead>
            )}
            <TableHead scope="col" aria-sort={ariaSort("number")}>
              {renderSortHeader("Invoice", "number")}
            </TableHead>
            <TableHead scope="col" className="hidden xl:table-cell">
              Client / project
            </TableHead>
            <TableHead
              scope="col"
              aria-sort={ariaSort("issued")}
              className="hidden xl:table-cell"
            >
              {renderSortHeader("Issued", "issued")}
            </TableHead>
            <TableHead scope="col" aria-sort={ariaSort("due")}>
              {renderSortHeader("Due", "due")}
            </TableHead>
            <TableHead scope="col" className="hidden xl:table-cell">
              Status
            </TableHead>
            <TableHead
              scope="col"
              className="text-right"
              aria-sort={ariaSort("amount")}
            >
              {renderSortHeader("Amount", "amount")}
            </TableHead>
            <TableHead scope="col" className="w-px pr-4 text-right">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((invoice) => (
            <InvoiceRow
              key={invoice.id}
              invoice={invoice}
              canManage={canManage}
              onDuplicate={() => onDuplicate(invoice.id)}
              onDelete={() => onDelete(invoice.id)}
              isDuplicatePending={pendingIds.has(invoice.id)}
              isSelected={selectedIds.has(invoice.id)}
              onSelectChange={
                canManage
                  ? (checked) => onSelectRow(invoice.id, checked)
                  : undefined
              }
              onStatusUpdate={onRefresh}
              onClickRow={() => onPreview(invoice.id)}
            />
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
