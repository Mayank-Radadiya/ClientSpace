"use client";

import { useState } from "react";
import { PlusIcon, EyeIcon, XIcon } from "lucide-react";
import { Dialog, DialogTrigger, DialogPortal } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { InvoiceBuilder } from "./InvoiceBuilder";

interface Client {
  id: string;
  companyName: string | null;
  contactName: string | null;
  email: string;
}

interface Project {
  id: string;
  clientId: string;
  name: string;
}

interface CreateInvoiceDialogProps {
  clients: Client[];
  projects: Project[];
  triggerId?: string;
  defaultClientId?: string;
  defaultProjectId?: string;
}

export function CreateInvoiceDialog({
  clients,
  projects,
  triggerId,
  defaultClientId,
  defaultProjectId,
}: CreateInvoiceDialogProps) {
  const [open, setOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [showConfirmClose, setShowConfirmClose] = useState(false);

  const handleSuccess = () => {
    setOpen(false);
    setPreviewOpen(false);
    setIsDirty(false);
    setShowConfirmClose(false);
  };

  const handleCloseAttempt = () => {
    if (isDirty) {
      setShowConfirmClose(true);
    } else {
      handleSuccess();
    }
  };

  const forceClose = () => {
    handleSuccess();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          handleCloseAttempt();
        } else {
          setOpen(true);
        }
      }}
    >
      <DialogTrigger
        id={triggerId}
        render={
          <Button>
            <PlusIcon />
            Create Invoice
          </Button>
        }
      />

      {/* We use a raw DialogPortal to completely customize the modal shell instead of the default DialogPopup */}
      {open && (
        <DialogPortal>
          <div className="motion-safe:animate-in motion-safe:fade-in fixed inset-0 z-50 flex items-center justify-center bg-(--inv-backdrop) p-4 motion-safe:duration-(--duration-base) motion-safe:ease-(--ease-out-quart) sm:p-6">
            <div
              className={`bg-popover motion-safe:animate-in motion-safe:slide-in-from-bottom-2 relative flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-xl border shadow-(--shadow-popover) motion-safe:duration-(--duration-base) motion-safe:ease-(--ease-out-quart) ${previewOpen ? "max-w-[1360px]" : "max-w-[680px]"}`}
              role="dialog"
              aria-modal="true"
            >
              {/* Confirm Close Guard */}
              {showConfirmClose && (
                <div className="bg-popover motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-2 absolute inset-x-0 top-0 z-50 flex flex-wrap items-center justify-between gap-2 border-b p-4 shadow-(--shadow-popover) motion-safe:duration-(--duration-fast) motion-safe:ease-(--ease-out-quart)">
                  <span className="text-sm font-medium">Discard changes?</span>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setShowConfirmClose(false)}
                      className="pointer-coarse:min-h-11"
                    >
                      Keep editing
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      onClick={forceClose}
                      className="pointer-coarse:min-h-11"
                    >
                      Discard
                    </Button>
                  </div>
                </div>
              )}

              {/* Modal Header */}
              <div className="bg-popover sticky top-0 z-40 flex shrink-0 items-center justify-between gap-3 border-b px-4 py-3 sm:px-6">
                <div>
                  <h2 className="text-xl font-semibold tracking-tight">
                    Create Invoice
                  </h2>
                  <div className="mt-1">
                    <Badge variant="secondary" dot>
                      Draft
                    </Badge>
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-lg"
                    onClick={() => setPreviewOpen(!previewOpen)}
                    className="text-muted-foreground aria-pressed:bg-accent-blue-soft aria-pressed:text-accent-blue hidden md:inline-flex pointer-coarse:size-11"
                    aria-pressed={previewOpen}
                    title="Toggle Preview"
                  >
                    <EyeIcon />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-lg"
                    onClick={handleCloseAttempt}
                    className="text-muted-foreground pointer-coarse:size-11"
                    title="Close"
                  >
                    <XIcon />
                  </Button>
                </div>
              </div>

              {/* Modal Body */}
              <div className="relative flex min-h-0 flex-1 overflow-y-auto">
                <InvoiceBuilder
                  clients={clients}
                  projects={projects}
                  defaultClientId={defaultClientId}
                  defaultProjectId={defaultProjectId}
                  onSuccess={forceClose}
                  onCancel={handleCloseAttempt}
                  previewOpen={previewOpen}
                  setIsDirty={setIsDirty}
                />
              </div>
            </div>
          </div>
        </DialogPortal>
      )}
    </Dialog>
  );
}
