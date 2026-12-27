"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trpc } from "@/trpc/client";
import type { ClientListItem } from "../client.types";

type EditClientModalProps = {
  open: boolean;
  client: ClientListItem | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
  onInvalidate: () => void;
};

export function EditClientModal({
  open,
  client,
  onClose,
  onSuccess,
  onError,
  onInvalidate,
}: EditClientModalProps) {
  const [companyName, setCompanyName] = useState("");
  const [contactName, setContactName] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [previousClient, setPreviousClient] = useState<ClientListItem | null>(
    null,
  );
  if (client !== previousClient) {
    setPreviousClient(client);
    if (client) {
      setCompanyName(client.companyName ?? "");
      setContactName(client.contactName ?? "");
      setErrors({});
    }
  }

  const updateMutation = trpc.clients.updateClient.useMutation({
    onSuccess: () => {
      onInvalidate();
      onClose();
      onSuccess(`${companyName} updated successfully`);
    },
    onError: (err) => {
      onError(err.message || "Failed to update client");
    },
  });

  function validate() {
    const errs: Record<string, string> = {};
    if (!companyName.trim()) errs.companyName = "Company name is required";
    if (!contactName.trim()) errs.contactName = "Contact name is required";
    setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!client || !validate()) return;
    updateMutation.mutate({
      clientId: client.id,
      companyName: companyName.trim(),
      contactName: contactName.trim(),
    });
  }

  return (
    <Dialog
      open={open && !!client}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent className="max-w-md overflow-y-auto p-5 sm:p-6">
        <DialogTitle className="mb-4">Edit client</DialogTitle>
        <form noValidate onSubmit={handleSubmit} className="space-y-4">
          {(
            [
              {
                id: "companyName",
                label: "Company name",
                value: companyName,
                setValue: setCompanyName,
              },
              {
                id: "contactName",
                label: "Contact name",
                value: contactName,
                setValue: setContactName,
              },
            ] as const
          ).map(({ id, label, value, setValue }) => (
            <div className="space-y-1.5" key={id}>
              <Label htmlFor={`edit-${id}`}>{label}</Label>
              <Input
                id={`edit-${id}`}
                className="border-control bg-background pointer-coarse:min-h-11"
                value={value}
                onChange={(event) => setValue(event.target.value)}
                onBlur={validate}
                required
                aria-invalid={Boolean(errors[id])}
                aria-describedby={errors[id] ? `edit-${id}-error` : undefined}
              />
              {errors[id] && (
                <p id={`edit-${id}-error`} className="text-sm text-(--danger)">
                  {errors[id]}
                </p>
              )}
            </div>
          ))}
          <div className="bg-muted rounded-lg p-3">
            <p className="text-muted-foreground text-xs">Email</p>
            <p className="text-sm break-all">{client?.email}</p>
          </div>
          <div className="border-border flex flex-wrap justify-end gap-2 border-t pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="border-control pointer-coarse:min-h-11"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={updateMutation.isPending}
              className="pointer-coarse:min-h-11"
            >
              {updateMutation.isPending && (
                <Loader2
                  aria-hidden="true"
                  className="motion-safe:animate-spin"
                />
              )}
              {updateMutation.isPending ? "Saving…" : "Save changes"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
