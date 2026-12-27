"use client";

import { AnimatePresence, motion } from "motion/react";
import { Send, FileDown, Trash2, CheckCircle2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface InvoiceBulkActionBarProps {
  selectedCount: number;
  totalCount: number;
  onClearSelection: () => void;
  onSelectAll: () => void;
  onMarkSent: () => void;
  onDownload: () => void;
  onDelete: () => void;
  onMarkPaid: () => void;
}

export function InvoiceBulkActionBar({
  selectedCount,
  totalCount,
  onClearSelection,
  onSelectAll,
  onMarkSent,
  onDownload,
  onDelete,
  onMarkPaid,
}: InvoiceBulkActionBarProps) {
  const canSelectAll = selectedCount > 0 && selectedCount < totalCount;

  return (
    <AnimatePresence>
      {selectedCount > 0 && (
        <motion.div
          initial={{ y: 40, opacity: 0, scale: 0.95 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          exit={{ y: 40, opacity: 0, scale: 0.95 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className={cn(
            "fixed right-4 bottom-6 left-4 z-50 rounded-xl p-1.5 shadow-sm md:right-auto md:left-1/2 md:w-max md:-translate-x-1/2",
            "bg-popover text-popover-foreground border",
            "motion-reduce:transform-none motion-reduce:transition-none",
          )}
        >
          <div className="relative flex flex-wrap items-center justify-center gap-1 md:flex-nowrap">
            <div className="flex items-center gap-3 px-3 py-1">
              <span className="bg-muted text-foreground inline-flex h-7 items-center rounded-md px-2 text-xs font-semibold tabular-nums">
                {selectedCount} selected
              </span>
              {canSelectAll && (
                <button
                  type="button"
                  className="text-muted-foreground hover:text-foreground text-xs font-medium underline-offset-4 hover:underline pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                  onClick={onSelectAll}
                >
                  Select all
                </button>
              )}
            </div>

            <div className="bg-border mx-1 hidden h-6 w-px md:block" />

            <div className="flex flex-wrap items-center justify-center gap-1 px-1">
              <Button
                variant="ghost"
                size="sm"
                onClick={onMarkSent}
                className="text-muted-foreground h-9 text-xs pointer-coarse:min-h-11 pointer-coarse:min-w-11"
              >
                <Send className="mr-1.5 h-3.5 w-3.5" />
                Mark as sent
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={onDownload}
                className="text-muted-foreground h-9 text-xs pointer-coarse:min-h-11 pointer-coarse:min-w-11"
              >
                <FileDown className="mr-1.5 h-3.5 w-3.5" />
                Download
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={onMarkPaid}
                className="text-muted-foreground h-9 text-xs pointer-coarse:min-h-11 pointer-coarse:min-w-11"
              >
                <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                Mark paid
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={onDelete}
                className="text-danger h-9 text-xs pointer-coarse:min-h-11 pointer-coarse:min-w-11"
              >
                <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                Delete
              </Button>
            </div>

            <div className="bg-border mx-1 hidden h-6 w-px md:block" />

            <button
              type="button"
              onClick={onClearSelection}
              className="hidden h-9 w-9 items-center justify-center rounded-full text-[var(--inv-text-muted)] transition-colors hover:bg-[var(--inv-surface-elevated)] hover:text-[var(--inv-text-primary)] md:flex pointer-coarse:size-11"
              aria-label="Clear invoice selection"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
