"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Send, FileDown, Trash2, CheckCircle2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface InvoiceBulkActionBarProps {
  selectedCount: number;
  pending: boolean;
  sendCount: number;
  payCount: number;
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
  pending,
  sendCount,
  payCount,
  totalCount,
  onClearSelection,
  onSelectAll,
  onMarkSent,
  onDownload,
  onDelete,
  onMarkPaid,
}: InvoiceBulkActionBarProps) {
  const reducedMotion = useReducedMotion();
  const hidden = { y: reducedMotion ? 0 : 8, opacity: 0 };
  const canSelectAll = selectedCount > 0 && selectedCount < totalCount;

  return (
    <AnimatePresence>
      {selectedCount > 0 && (
        <motion.div
          initial={hidden}
          animate={{ y: 0, opacity: 1 }}
          exit={hidden}
          transition={{
            duration: reducedMotion ? 0 : 0.2,
            ease: [0.165, 0.84, 0.44, 1],
          }}
          className={cn(
            "fixed right-4 bottom-6 left-4 z-50 rounded-xl p-1.5 shadow-(--shadow-popover) md:right-auto md:left-1/2 md:w-max md:-translate-x-1/2",
            "bg-popover text-popover-foreground border",
            "motion-reduce:transition-none",
          )}
        >
          <div className="relative flex flex-wrap items-center justify-center gap-1 md:flex-nowrap">
            <div className="flex items-center gap-3 px-3 py-1">
              <span className="bg-muted text-foreground inline-flex h-7 items-center rounded-md px-2 text-xs font-semibold tabular-nums">
                {pending ? "Working…" : selectedCount + " selected"}
              </span>
              {canSelectAll && (
                <button
                  type="button"
                  className="text-muted-foreground hover:text-foreground active:text-link focus-visible:outline-ring cursor-pointer rounded-sm text-xs font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                  disabled={pending}
                  onClick={onSelectAll}
                >
                  Select page
                </button>
              )}
            </div>

            <div className="bg-border mx-1 hidden h-6 w-px md:block" />

            <div className="flex flex-wrap items-center justify-center gap-1 px-1">
              <Button
                variant="ghost"
                size="sm"
                disabled={pending || !sendCount}
                onClick={onMarkSent}
                className="text-muted-foreground h-9 text-xs pointer-coarse:min-h-11 pointer-coarse:min-w-11"
              >
                <Send className="mr-1.5 h-3.5 w-3.5" />
                Mark as sent ({sendCount})
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={pending}
                onClick={onDownload}
                className="text-muted-foreground h-9 text-xs pointer-coarse:min-h-11 pointer-coarse:min-w-11"
              >
                <FileDown className="mr-1.5 h-3.5 w-3.5" />
                Download ZIP
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={pending || !payCount}
                onClick={onMarkPaid}
                className="text-muted-foreground h-9 text-xs pointer-coarse:min-h-11 pointer-coarse:min-w-11"
              >
                <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                Mark paid ({payCount})
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={pending}
                onClick={onDelete}
                className="text-danger h-9 text-xs pointer-coarse:min-h-11 pointer-coarse:min-w-11"
              >
                <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                Delete
              </Button>
            </div>

            <div className="bg-border mx-1 hidden h-6 w-px md:block" />

            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={pending}
              onClick={onClearSelection}
              className="text-muted-foreground hidden md:inline-flex pointer-coarse:size-11"
              aria-label="Clear invoice selection"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
