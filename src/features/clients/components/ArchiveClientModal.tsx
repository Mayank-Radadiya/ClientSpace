"use client";

import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { Archive, X, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { trpc } from "@/trpc/client";
import type { ClientListItem } from "../client.types";

type ArchiveClientModalProps = {
  open: boolean;
  client: ClientListItem | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
  onInvalidate: () => void;
};

export function ArchiveClientModal({
  open,
  client,
  onClose,
  onSuccess,
  onError,
  onInvalidate,
}: ArchiveClientModalProps) {
  const reducedMotion = useReducedMotion();
  const archiveMutation = trpc.clients.archiveClient.useMutation({
    onSuccess: () => {
      onInvalidate();
      onClose();
      onSuccess(
        `${client?.companyName ?? client?.email} archived successfully`,
      );
    },
    onError: (err) => {
      onError(err.message || "Failed to archive client");
    },
  });

  const displayName =
    client?.companyName ??
    client?.contactName ??
    client?.email ??
    "this client";

  function handleClose() {
    onClose();
  }

  return (
    <AnimatePresence>
      {open && client && (
        <>
          <motion.div
            initial={reducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reducedMotion ? undefined : { opacity: 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.18 }}
            className="fixed inset-0 z-50 bg-(--inv-backdrop) backdrop-blur-[2px]"
            onClick={handleClose}
          />
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, scale: 0.98, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reducedMotion ? undefined : { opacity: 0, scale: 0.98, y: 8 }}
            transition={{
              duration: reducedMotion ? 0 : 0.2,
              ease: [0.25, 1, 0.5, 1],
            }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="border-border bg-popover relative w-full max-w-[440px] overflow-hidden rounded-(--radius-panel) border shadow-(--shadow-popover)">
              {/* Header */}
              <div className="border-border flex items-center justify-between border-b px-6 py-4">
                <div className="flex items-center gap-3">
                  <div className="bg-accent-blue-soft flex h-9 w-9 items-center justify-center rounded-full">
                    <Archive
                      className="text-accent-blue h-4 w-4"
                      aria-hidden="true"
                    />
                  </div>
                  <h2 className="text-foreground text-lg font-semibold tracking-tight">
                    Archive client?
                  </h2>
                </div>
                <button
                  type="button"
                  aria-label="Close modal"
                  onClick={handleClose}
                  className="text-muted-foreground hover:bg-muted hover:text-foreground transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-popover flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none pointer-coarse:size-11"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="space-y-5 px-6 py-5">
                <p className="text-muted-foreground text-sm leading-relaxed">
                  Are you sure you want to archive{" "}
                  <span className="text-foreground font-semibold">
                    {displayName}
                  </span>
                  ?
                </p>

                <div className="border-border bg-muted/40 space-y-2 rounded-lg border p-4">
                  <p className="text-foreground mb-2 text-xs font-medium">
                    What happens next:
                  </p>
                  {[
                    "Client will be hidden from default views",
                    "No new projects can be created",
                    "Existing projects remain untouched",
                  ].map((info) => (
                    <div key={info} className="flex items-start gap-2">
                      <Archive
                        className="text-muted-foreground mt-0.5 h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <p className="text-muted-foreground text-xs">{info}</p>
                    </div>
                  ))}
                </div>

                {/* Footer */}
                <div className="flex items-center justify-end gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={handleClose}
                    className="border-input bg-card text-foreground hover:bg-muted transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-popover cursor-pointer rounded-lg border px-4 py-2 text-sm font-medium shadow-(--shadow-control) focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none motion-safe:active:scale-[0.985] pointer-coarse:min-h-11"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      client && archiveMutation.mutate({ clientId: client.id })
                    }
                    disabled={archiveMutation.isPending}
                    className={cn(
                      "text-primary-foreground bg-primary hover:bg-primary-hover transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-popover inline-flex cursor-pointer items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium shadow-(--shadow-primary) focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 motion-safe:active:scale-[0.985] pointer-coarse:min-h-11",
                    )}
                  >
                    {archiveMutation.isPending && (
                      <Loader2
                        className="h-3.5 w-3.5 animate-spin"
                        aria-hidden="true"
                      />
                    )}
                    Archive client
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
