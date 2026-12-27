"use client";

import { useState } from "react";
import { Trash2, Loader2, AlertTriangle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { trpc } from "@/trpc/client";
import { toast } from "sonner";

type DeleteProjectDialogProps = {
  projectId: string;
  projectName: string;
  onDeleted?: () => void;
};

export function DeleteProjectDialog({
  projectId,
  projectName,
  onDeleted,
}: DeleteProjectDialogProps) {
  const [open, setOpen] = useState(false);
  const utils = trpc.useUtils();

  const deleteMutation = trpc.project.delete.useMutation({
    onSuccess: async () => {
      await Promise.all([
        utils.project.getAll.invalidate(),
        utils.project.getBootstrap.invalidate(),
        utils.dashboard.getMetrics.invalidate(),
        utils.dashboard.getRecentProjects.invalidate(),
        utils.analytics.getDashboardStats.invalidate(),
        utils.clients.getBootstrap.invalidate(),
      ]);
      toast.success(`"${projectName}" deleted`);
      setOpen(false);
      onDeleted?.();
    },
    onError: (err) => {
      toast.error(err.message || "Failed to delete project");
    },
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger>
        <Button
          variant="ghost"
          size="icon"
          className="text-muted-foreground transition-control hover:bg-danger-soft hover:text-danger hover:ring-danger/20 h-8 w-8 rounded-lg ring-1 ring-transparent"
          title="Delete project"
          aria-label="Delete project"
          onClick={(e) => {
            e.stopPropagation();
          }}
        >
          <Trash2 className="size-4" />
        </Button>
      </DialogTrigger>

      <DialogContent className="bg-popover border-border overflow-hidden rounded-xl border p-0 shadow-(--shadow-popover) sm:max-w-md">
        <div className="border-border bg-card border-b p-6 pb-4">
          <div className="flex items-center gap-3.5">
            <div className="bg-danger-soft text-danger border-danger/20 flex size-10 shrink-0 items-center justify-center rounded-lg border">
              <AlertTriangle className="size-5" aria-hidden="true" />
            </div>
            <DialogHeader className="p-0">
              <DialogTitle className="p-0 text-lg font-semibold tracking-tight">
                Delete project
              </DialogTitle>
              <DialogDescription className="text-muted-foreground text-xs">
                Permanent removal
              </DialogDescription>
            </DialogHeader>
          </div>
        </div>

        <div className="p-6">
          <p className="text-muted-foreground text-sm leading-relaxed">
            You are about to permanently delete{" "}
            <span className="text-foreground font-semibold">
              &ldquo;{projectName}&rdquo;
            </span>
            . This action cannot be undone.
          </p>
        </div>

        <DialogFooter className="border-border bg-muted/30 gap-2 border-t px-6 py-4">
          <Button
            variant="outline"
            disabled={deleteMutation.isPending}
            onClick={() => setOpen(false)}
            className="transition-control h-9 rounded-lg px-4 text-sm font-medium"
          >
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={deleteMutation.isPending}
            onClick={() => deleteMutation.mutate({ id: projectId })}
            className="transition-control h-9 rounded-lg px-4 text-sm font-medium motion-safe:active:scale-[0.98]"
          >
            {deleteMutation.isPending ? (
              <>
                <Loader2 className="mr-2 size-4 animate-spin" />
                Deleting…
              </>
            ) : (
              "Delete project"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
