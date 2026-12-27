"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Archive, Download, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";

type BulkActionBarProps = {
  count: number;
  onClear: () => void;
  onArchive: () => void;
  onDelete: () => void;
  onExport: () => void;
  archiving?: boolean;
};

export function BulkActionBar({
  count,
  onClear,
  onArchive,
  onDelete,
  onExport,
  archiving,
}: BulkActionBarProps) {
  const reducedMotion = useReducedMotion();
  return (
    <AnimatePresence>
      {count > 0 && (
        <motion.div
          initial={reducedMotion ? false : { y: 8, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={reducedMotion ? undefined : { y: 8, opacity: 0 }}
          transition={{
            duration: reducedMotion ? 0 : 0.2,
            ease: [0.165, 0.84, 0.44, 1],
          }}
          className="border-border bg-popover fixed bottom-4 left-1/2 z-40 flex w-max max-w-[calc(100%-2rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-1 rounded-(--radius-panel) border p-2 shadow-(--shadow-popover) sm:bottom-8"
        >
          <span
            className="bg-accent-blue-soft text-accent-blue rounded-full px-2.5 py-1 text-xs font-medium tabular-nums"
            aria-live="polite"
          >
            {count} selected
          </span>
          <Button
            variant="ghost"
            size="sm"
            className="pointer-coarse:min-h-11"
            onClick={onArchive}
            disabled={archiving}
          >
            <Archive aria-hidden="true" /> Archive
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="pointer-coarse:min-h-11"
            onClick={onExport}
          >
            <Download aria-hidden="true" /> Export
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="hover:bg-danger-soft text-(--danger) pointer-coarse:min-h-11"
            onClick={onDelete}
          >
            <Trash2 aria-hidden="true" /> Delete
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Clear selected clients"
            className="pointer-coarse:size-11"
            onClick={onClear}
          >
            <X aria-hidden="true" />
          </Button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
