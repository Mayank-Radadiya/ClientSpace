"use client";

import { useRef, useState, type FormEvent, type RefObject } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trpc } from "@/trpc/client";
import {
  webhookEventLabels,
  webhookEventTypes,
  type WebhookEventType,
} from "../events";

export type SubscriptionDialogIntent =
  | { kind: "create" }
  | { kind: "rotate" | "delete"; id: string };

export function SubscriptionDialog({
  intent,
  opener,
  workspaceOrgId,
  onClose,
  onChanged,
}: {
  intent: SubscriptionDialogIntent | null;
  opener: RefObject<HTMLButtonElement | null>;
  workspaceOrgId: string;
  onClose: () => void;
  onChanged: (removedId?: string) => void;
}) {
  const create = trpc.webhooks.create.useMutation({ gcTime: 0 });
  const rotate = trpc.webhooks.rotate.useMutation({ gcTime: 0 });
  const remove = trpc.webhooks.remove.useMutation();
  const [endpoint, setEndpoint] = useState("");
  const [events, setEvents] = useState<WebhookEventType[]>([]);
  const [error, setError] = useState("");
  const [secret, setSecret] = useState<string | null>(null);
  const submitting = useRef(false);
  const busy = create.isPending || rotate.isPending || remove.isPending;
  const dialog = secret ? { kind: "secret" as const, secret } : intent;

  function resetAndClose() {
    setEndpoint("");
    setEvents([]);
    setError("");
    setSecret(null);
    onClose();
  }

  function close() {
    if (!submitting.current) resetAndClose();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || !intent || secret) return;
    submitting.current = true;
    setError("");
    const expectedOrgId = workspaceOrgId;
    try {
      if (intent.kind === "delete") {
        await remove.mutateAsync({ expectedOrgId, id: intent.id });
        onChanged(intent.id);
        resetAndClose();
        toast.success("Webhook removed.");
      } else {
        const result =
          intent.kind === "create"
            ? await create.mutateAsync({ expectedOrgId, url: endpoint, events })
            : await rotate.mutateAsync({ expectedOrgId, id: intent.id });
        setSecret(result.secret);
        onChanged();
      }
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The webhook change could not be saved.",
      );
    } finally {
      create.reset();
      rotate.reset();
      submitting.current = false;
    }
  }

  async function copySecret(secret: string) {
    try {
      await navigator.clipboard.writeText(secret);
      toast.success("Signing secret copied.");
    } catch {
      setError("Select and copy the signing secret manually.");
    }
  }

  const title =
    dialog?.kind === "secret"
      ? "Signing secret"
      : dialog?.kind === "delete"
        ? "Delete webhook"
        : dialog?.kind === "rotate"
          ? "Rotate signing secret"
          : "Add outbound webhook";

  return (
    <Dialog
      open={dialog !== null}
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogPopup
        showCloseButton={!busy}
        bottomStickOnMobile={false}
        finalFocus={opener}
      >
        <DialogHeader className="shrink-0">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {dialog?.kind === "secret"
              ? "Copy this secret now. You will not see it again after closing this window."
              : dialog?.kind === "delete"
                ? "Deleting this webhook also removes its delivery history."
                : dialog?.kind === "rotate"
                  ? "Future deliveries will be signed with a new secret. Update your receiver after rotating."
                  : "ClientSpace will sign each event it sends to this endpoint."}
          </DialogDescription>
        </DialogHeader>
        {dialog?.kind === "secret" ? (
          <>
            <div className="min-h-0 space-y-2 overflow-y-auto overscroll-contain px-6 pb-6">
              <Label htmlFor="outbound-signing-secret">Secret</Label>
              <Input
                id="outbound-signing-secret"
                className="font-mono"
                value={dialog.secret}
                autoComplete="off"
                readOnly
                onFocus={(event) => event.target.select()}
              />
              {error && (
                <p role="alert" className="text-destructive text-sm">
                  {error}
                </p>
              )}
            </div>
            <DialogFooter className="shrink-0">
              <Button type="button" variant="ghost" onClick={() => close()}>
                Done
              </Button>
              <Button
                type="button"
                onClick={() => void copySecret(dialog.secret)}
              >
                Copy secret
              </Button>
            </DialogFooter>
          </>
        ) : (
          <form
            className="flex min-h-0 flex-col"
            onSubmit={(event) => void submit(event)}
          >
            {(dialog?.kind === "create" || error) && (
              <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain px-6 pb-6">
                {dialog?.kind === "create" && (
                  <>
                    <div className="space-y-2">
                      <Label htmlFor="outbound-endpoint">Endpoint URL</Label>
                      <Input
                        id="outbound-endpoint"
                        type="url"
                        value={endpoint}
                        placeholder="https://example.com/webhooks"
                        autoComplete="off"
                        maxLength={2048}
                        required
                        disabled={busy}
                        onChange={(event) => setEndpoint(event.target.value)}
                      />
                    </div>
                    <fieldset disabled={busy} className="space-y-2">
                      <legend className="text-foreground mb-2 text-xs font-medium">
                        Events
                      </legend>
                      <div className="space-y-1.5">
                        {webhookEventTypes.map((type) => (
                          <label
                            key={type}
                            className="border-border hover:border-border-strong hover:bg-muted/40 transition-control flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-sm"
                          >
                            <input
                              type="checkbox"
                              className="accent-primary size-4 rounded"
                              checked={events.includes(type)}
                              onChange={(event) =>
                                setEvents(
                                  event.target.checked
                                    ? [...events, type]
                                    : events.filter((value) => value !== type),
                                )
                              }
                            />
                            {webhookEventLabels[type]}
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  </>
                )}
                {error && (
                  <p role="alert" className="text-destructive text-sm">
                    {error}
                  </p>
                )}
              </div>
            )}
            <DialogFooter className="shrink-0">
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={() => close()}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant={dialog?.kind === "delete" ? "destructive" : "default"}
                disabled={
                  busy ||
                  (dialog?.kind === "create" &&
                    (!endpoint.trim() || !events.length))
                }
              >
                {busy ? "Saving…" : title}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogPopup>
    </Dialog>
  );
}
