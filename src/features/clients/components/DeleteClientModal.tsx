"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trpc } from "@/lib/trpc/client";
import type { ClientListItem } from "../client.types";

type DeleteClientModalProps = {
  clients: readonly ClientListItem[];
  bulk?: boolean;
  onClose: () => void;
  onDeleted: (ids: string[]) => void;
  onAttemptSettled: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
};

export function DeleteClientModal({
  clients,
  bulk = false,
  onClose,
  onDeleted,
  onAttemptSettled,
  onSuccess,
  onError,
}: DeleteClientModalProps) {
  const [confirmText, setConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);
  const deleteMutation = trpc.clients.deleteClient.useMutation();

  const count = clients.length;
  const client = clients[0];
  const countLabel = `${count} client${count === 1 ? "" : "s"}`;
  const target = bulk
    ? `${countLabel} selected`
    : client?.companyName || client?.contactName || client?.email;

  function close() {
    if (deleting) return;
    setConfirmText("");
    onClose();
  }

  async function handleDelete(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (confirmText !== "DELETE" || deleting || count === 0) return;

    setDeleting(true);
    try {
      const results = await Promise.allSettled(
        clients.map(({ id }) => deleteMutation.mutateAsync({ clientId: id })),
      );
      const deletedIds = results.flatMap((result) =>
        result.status === "fulfilled" ? [result.value.id] : [],
      );
      const failedCount = count - deletedIds.length;

      if (failedCount > 0) {
        const failure = results.find((result) => result.status === "rejected");
        const message =
          failure?.reason instanceof Error ? failure.reason.message : "";
        onError(
          bulk
            ? `Confirmed deletion of ${deletedIds.length} of ${countLabel}. Refreshing the client list to check the rest.`
            : message ||
                "Could not confirm the deletion. Refreshing client details.",
        );
      } else {
        onSuccess(bulk ? `Deleted ${countLabel}` : `${target} deleted`);
      }

      setConfirmText("");
      onClose();
      if (deletedIds.length > 0) onDeleted(deletedIds);
    } finally {
      onAttemptSettled();
      setDeleting(false);
    }
  }

  return (
    <AlertDialog open={count > 0} onOpenChange={(open) => !open && close()}>
      <AlertDialogContent className="max-w-md overflow-y-auto">
        <AlertDialogHeader>
          <AlertDialogTitle>
            {bulk ? `Delete ${countLabel}?` : "Delete client?"}
          </AlertDialogTitle>
          <AlertDialogDescription>
            This will permanently delete {target}. This action cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>

        <form onSubmit={handleDelete}>
          <div className="space-y-2 px-6 pb-4">
            <Label htmlFor="confirm-client-deletion">
              Type DELETE to confirm
            </Label>
            <Input
              id="confirm-client-deletion"
              value={confirmText}
              onChange={(event) => setConfirmText(event.target.value)}
              autoComplete="off"
              disabled={deleting}
            />
          </div>

          <AlertDialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={close}
              disabled={deleting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="destructive"
              disabled={confirmText !== "DELETE" || deleting}
            >
              {deleting
                ? "Deleting…"
                : bulk
                  ? `Delete ${countLabel}`
                  : "Delete client"}
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
