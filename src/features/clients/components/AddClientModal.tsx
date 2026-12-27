"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { inviteClientSchema, type InviteClientInput } from "../schemas";
import { inviteClientAction, resendInviteAction } from "../server/actions";

type AddClientModalProps = {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
};

const fields = [
  { name: "companyName", label: "Company name", autoComplete: "organization" },
  { name: "contactName", label: "Contact name", autoComplete: "name" },
  { name: "email", label: "Email address", autoComplete: "email" },
] as const;

export function AddClientModal({
  open,
  onClose,
  onSuccess,
}: AddClientModalProps) {
  return open ? <InviteForm onClose={onClose} onSuccess={onSuccess} /> : null;
}

function InviteForm({
  onClose,
  onSuccess,
}: Pick<AddClientModalProps, "onClose" | "onSuccess">) {
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<
    Partial<Record<keyof InviteClientInput, string[]>>
  >({});
  const [formError, setFormError] = useState("");
  const [pendingInviteId, setPendingInviteId] = useState<string>();

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const form = new FormData(event.currentTarget);
    const parsed = inviteClientSchema.safeParse(Object.fromEntries(form));
    setErrors({});
    setFormError("");

    if (!parsed.success) {
      setErrors(parsed.error.flatten().fieldErrors);
      return;
    }

    setSubmitting(true);
    try {
      const result = pendingInviteId
        ? await resendInviteAction(pendingInviteId)
        : await inviteClientAction(parsed.data);

      if ("error" in result) {
        if (typeof result.error === "string") {
          setFormError(result.error);
        } else {
          setErrors(result.error);
        }
        if (result.pendingInviteId) setPendingInviteId(result.pendingInviteId);
        return;
      }

      if (result.delivery === "sent") {
        toast.success("Invitation submitted for delivery.");
      } else {
        toast.warning(result.warning);
      }

      onSuccess();
      onClose();
    } catch {
      setFormError("Could not send the invitation. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !submitting && onClose()}>
      <DialogContent
        className="max-w-md overflow-y-auto p-6"
        closeProps={{ disabled: submitting }}
      >
        <DialogTitle className="text-lg font-semibold">Add client</DialogTitle>
        <DialogDescription className="text-muted-foreground mt-1 text-sm">
          We’ll email the primary contact an invitation to the client portal. If
          the email is already on your client list, we’ll use the saved company
          and contact names.
        </DialogDescription>

        <form noValidate onSubmit={handleSubmit} className="mt-5 space-y-4">
          {fields.map(({ name, label, autoComplete }) => {
            const id = `invite-${name}`;
            const error = errors[name]?.[0];

            return (
              <div key={name} className="space-y-2">
                <Label htmlFor={id}>{label}</Label>
                <Input
                  id={id}
                  name={name}
                  type={name === "email" ? "email" : "text"}
                  autoComplete={autoComplete}
                  required
                  disabled={submitting}
                  aria-invalid={!!error}
                  aria-describedby={error ? `${id}-error` : undefined}
                  onChange={
                    name === "email" && pendingInviteId
                      ? () => {
                          setPendingInviteId(undefined);
                          setFormError("");
                        }
                      : undefined
                  }
                />
                {error && (
                  <p
                    id={`${id}-error`}
                    className="text-destructive text-sm"
                    role="alert"
                  >
                    {error}
                  </p>
                )}
              </div>
            );
          })}

          {formError && (
            <p className="text-destructive text-sm" role="alert">
              {formError}
            </p>
          )}

          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              className="border-control pointer-coarse:min-h-11"
              disabled={submitting}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={submitting}
              className="pointer-coarse:min-h-11"
            >
              {submitting
                ? "Sending invitation…"
                : pendingInviteId
                  ? "Resend invite"
                  : "Add client and send invite"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
