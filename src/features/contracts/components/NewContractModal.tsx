"use client";

// src/features/contracts/components/NewContractModal.tsx
// Modal for creating a new contract — title + client selector + optional project selector.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { trpc } from "@/trpc/client";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { FileSignature, Loader2 } from "lucide-react";

interface NewContractModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function NewContractModal({
  open,
  onOpenChange,
}: NewContractModalProps) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [clientId, setClientId] = useState("");
  const [projectId, setProjectId] = useState("");

  // Fetch clients for the dropdown
  const { data: clientsData } = trpc.clients.getBootstrap.useQuery(undefined, {
    enabled: open,
  });

  // Fetch all projects and filter by clientId client-side
  const { data: projectsData } = trpc.projects.list.useQuery(
    { limit: 100 },
    { enabled: open && !!clientId },
  );

  // Filter projects by selected client
  const filteredProjects =
    projectsData?.items?.filter((p) => p.clientId === clientId) ?? [];

  const createMutation = trpc.contracts.create.useMutation({
    onSuccess(data) {
      onOpenChange(false);
      router.push(`/contracts/${data.id}`);
    },
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !clientId) return;
    createMutation.mutate({
      title: title.trim(),
      clientId,
      projectId: projectId || undefined,
      bodyHtml: "",
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[480px] pointer-coarse:[&_[data-slot=button]]:min-h-11 pointer-coarse:[&_[data-slot=button]]:min-w-11 pointer-coarse:[&_input]:min-h-11">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg">
            <FileSignature size={18} className="text-link" />
            New contract
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-2">
          {/* Title */}
          <div className="space-y-1.5">
            <Label htmlFor="contract-title">Contract title</Label>
            <Input
              id="contract-title"
              placeholder="e.g. Web Design Agreement — Acme Corp"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </div>

          {/* Client */}
          <div className="space-y-1.5">
            <Label htmlFor="contract-client">Client</Label>
            <select
              id="contract-client"
              value={clientId}
              onChange={(e) => {
                setClientId(e.target.value);
                setProjectId("");
              }}
              required
              className={cn(
                "border-control min-h-9 w-full min-w-0 rounded-md border pointer-coarse:min-h-11",
                "bg-card transition-control hover:border-accent-blue px-3 text-sm shadow-(--shadow-control)",
              )}
            >
              <option value="">Select a client…</option>
              {clientsData?.clients?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.companyName ?? c.contactName ?? c.email}
                </option>
              ))}
            </select>
          </div>

          {/* Project (optional) */}
          {clientId && (
            <div className="space-y-1.5">
              <Label htmlFor="contract-project">
                Link to project (optional)
              </Label>
              <select
                id="contract-project"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className={cn(
                  "border-control min-h-9 w-full min-w-0 rounded-md border pointer-coarse:min-h-11",
                  "bg-card transition-control hover:border-accent-blue px-3 text-sm shadow-(--shadow-control)",
                )}
              >
                <option value="">No project (standalone)</option>
                {filteredProjects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={!title.trim() || !clientId || createMutation.isPending}
              className="min-w-[120px]"
            >
              {createMutation.isPending ? (
                <Loader2 size={14} className="motion-safe:animate-spin" />
              ) : (
                "Create contract"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
