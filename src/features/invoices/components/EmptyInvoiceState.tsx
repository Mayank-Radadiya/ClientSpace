"use client";

// src/features/invoices/components/EmptyInvoiceState.tsx
// Clean, modern empty state for when no invoices exist.

import { FileText, Plus, Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";

// ─── Types ────────────────────────────────────────────────────────────────────

interface EmptyInvoiceStateProps {
  hasFilters?: boolean;
  onCreateClick?: () => void;
  onResetFilters?: () => void;
}

// ─── Component ────────────────────────────────────────────────────────────────

export function EmptyInvoiceState({
  hasFilters = false,
  onCreateClick,
  onResetFilters,
}: EmptyInvoiceStateProps) {
  if (hasFilters) {
    // Empty due to filters
    return (
      <div className="flex flex-col items-center justify-center px-4 py-12 text-center sm:py-16">
        <div className="bg-muted text-muted-foreground mb-4 grid size-12 place-items-center rounded-xl">
          <FileText className="size-6" />
        </div>
        <h3 className="text-foreground text-xl font-semibold tracking-tight">
          No invoices found
        </h3>
        <p className="text-muted-foreground mt-2 mb-6 max-w-sm text-sm">
          We couldn&apos;t find any invoices matching your current filters. Try
          adjusting your search or clearing the filters.
        </p>
        {onResetFilters && (
          <Button variant="outline" onClick={onResetFilters}>
            Clear all filters
          </Button>
        )}
      </div>
    );
  }

  // Truly empty - no invoices created yet
  return (
    <div className="flex flex-col items-center justify-center px-4 py-16 text-center sm:py-20">
      <div className="bg-accent-blue-soft text-accent-blue mb-4 grid size-12 place-items-center rounded-xl">
        <Receipt className="size-6" />
      </div>
      <h3 className="text-foreground text-xl font-semibold tracking-tight">
        Draft your first invoice
      </h3>
      <p className="text-muted-foreground mt-3 mb-8 max-w-md text-sm leading-relaxed">
        Get paid faster with beautiful, professional invoices. Track payments,
        manage billing details, and keep your finances effortlessly organized.
      </p>
      {onCreateClick && (
        <Button onClick={onCreateClick} size="lg">
          <Plus className="h-4 w-4" />
          Create Invoice
        </Button>
      )}
    </div>
  );
}
