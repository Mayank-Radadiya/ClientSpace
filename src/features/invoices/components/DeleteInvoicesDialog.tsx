"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogPopup,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
} from "@/components/ui/alert-dialog";
import type { ListedInvoice } from "../lib/invoice-list";
import { deleteInvoices } from "../server/actions";

export function DeleteInvoicesDialog({
  rows,
  onClose,
  onDeleted,
}: {
  rows: ListedInvoice[];
  onClose: () => void;
  onDeleted: () => void;
}) {
  const submitting = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const label =
    rows.length === 1 ? "INV-" + rows[0]!.number : rows.length + " invoices";
  async function confirm() {
    if (submitting.current) return;
    submitting.current = true;
    setPending(true);
    setError("");
    try {
      const result = await deleteInvoices(rows.map((row) => row.id));
      if (!result.success) {
        setError(
          (result.error ?? "Could not delete invoices.") +
            " No invoices were deleted.",
        );
        return;
      }
      toast.success(label + " deleted.");
      onDeleted();
    } catch {
      setError("Could not confirm deletion. Refresh the list before retrying.");
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open && !submitting.current) onClose();
      }}
    >
      <AlertDialogPopup>
        <AlertDialogHeader className="overflow-y-auto">
          <AlertDialogTitle>Delete {label}?</AlertDialogTitle>
          <AlertDialogDescription>
            This permanently deletes{" "}
            {rows.map((row) => "INV-" + row.number).join(", ")} and all
            associated line items. Clients will lose access to issued invoices.
            This cannot be undone.
          </AlertDialogDescription>
          {error && (
            <p className="text-danger text-sm" role="alert">
              {error}
            </p>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button variant="outline" disabled={pending} onClick={onClose}>
            Cancel
          </Button>
          <Button variant="destructive" disabled={pending} onClick={confirm}>
            {pending ? "Deleting…" : "Delete permanently"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
}
