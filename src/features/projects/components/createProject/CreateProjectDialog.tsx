"use client";

import { useState, useCallback } from "react";
import { Sparkles } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CreateProjectForm } from "./CreateProjectForm";

type Client = { id: string; companyName: string | null; email: string };

type CreateProjectDialogProps = {
  clients: Client[];
  defaultClientId?: string;
  onCreated?: () => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

export function CreateProjectDialog({
  clients,
  defaultClientId,
  onCreated,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
}: CreateProjectDialogProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : internalOpen;
  const setOpen = isControlled
    ? (controlledOnOpenChange ?? setInternalOpen)
    : setInternalOpen;

  const handleSuccess = useCallback(() => {
    setOpen(false);
    onCreated?.();
  }, [onCreated, setOpen]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="bg-popover overflow-hidden rounded-xl border p-0 shadow-(--shadow-popover) sm:max-w-[580px]">
        <div className="border-border bg-card border-b px-6 py-5">
          <div className="flex items-center gap-3">
            <div className="bg-accent-blue-soft text-accent-blue border-accent-blue/20 flex size-9 shrink-0 items-center justify-center rounded-lg border">
              <Sparkles className="size-4" aria-hidden="true" />
            </div>
            <DialogHeader className="p-0">
              <DialogTitle className="p-0 text-lg font-semibold tracking-tight">
                New project
              </DialogTitle>
              <DialogDescription className="text-muted-foreground text-xs">
                Set client assignment, timeline, budget, and scope details.
              </DialogDescription>
            </DialogHeader>
          </div>
        </div>

        <CreateProjectForm
          clients={clients}
          defaultClientId={defaultClientId}
          onSuccess={handleSuccess}
        />
      </DialogContent>
    </Dialog>
  );
}
