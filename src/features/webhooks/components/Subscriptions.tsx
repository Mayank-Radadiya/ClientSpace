"use client";

import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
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
import { trpc } from "@/lib/trpc/client";
import {
  webhookEventLabels,
  webhookEventTypes,
  type WebhookEventType,
} from "../events";
import { DeliveryHistory } from "./DeliveryHistory";

type DialogState =
  | { kind: "create" }
  | { kind: "rotate" | "delete"; id: string }
  | { kind: "secret"; secret: string };

function endpointLabel(destination: string) {
  try {
    const url = new URL(destination);
    return url.host + (url.pathname === "/" ? "" : url.pathname);
  } catch {
    return "Webhook endpoint";
  }
}

export function Subscriptions() {
  const list = trpc.webhooks.list.useInfiniteQuery(
    {},
    {
      getNextPageParam: (last) => last.nextCursor ?? undefined,
    },
  );
  const create = trpc.webhooks.create.useMutation({ gcTime: 0 });
  const rotate = trpc.webhooks.rotate.useMutation({ gcTime: 0 });
  const toggle = trpc.webhooks.toggle.useMutation();
  const remove = trpc.webhooks.remove.useMutation();
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [endpoint, setEndpoint] = useState("");
  const [events, setEvents] = useState<WebhookEventType[]>([]);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  const opener = useRef<HTMLButtonElement | null>(null);
  const busy =
    create.isPending ||
    rotate.isPending ||
    toggle.isPending ||
    remove.isPending;
  const subscriptions = list.data?.pages.flatMap((page) => page.items) ?? [];

  function openDialog(next: DialogState | null) {
    if (submitting.current) return;
    setError("");
    setEndpoint("");
    setEvents([]);
    setDialog(next);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || !dialog || dialog.kind === "secret") return;
    submitting.current = true;
    setError("");
    try {
      if (dialog.kind === "delete") {
        await remove.mutateAsync({ id: dialog.id });
        if (selected === dialog.id) setSelected(null);
        setDialog(null);
        toast.success("Webhook removed.");
      } else {
        const result =
          dialog.kind === "create"
            ? await create.mutateAsync({ url: endpoint, events })
            : await rotate.mutateAsync({ id: dialog.id });
        setDialog({ kind: "secret", secret: result.secret });
      }
      void list.refetch();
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

  async function toggleSubscription(id: string, active: boolean) {
    if (submitting.current) return;
    submitting.current = true;
    try {
      await toggle.mutateAsync({ id, active });
      await list.refetch();
      toast.success(active ? "Webhook activated." : "Webhook paused.");
    } catch (cause) {
      toast.error(
        cause instanceof Error
          ? cause.message
          : "The webhook could not be updated.",
      );
    } finally {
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
    <section aria-labelledby="outbound-webhooks-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="outbound-webhooks-heading" className="text-base font-semibold">
          Outbound webhooks
        </h2>
        <Button
          type="button"
          size="sm"
          disabled={busy || list.isError}
          onClick={(event) => {
            opener.current = event.currentTarget;
            openDialog({ kind: "create" });
          }}
        >
          Add webhook
        </Button>
      </div>
      {list.isPending ? (
        <div
          role="status"
          className="bg-muted h-24 animate-pulse rounded-lg motion-reduce:animate-none"
        >
          <span className="sr-only">Loading subscriptions</span>
        </div>
      ) : list.isError && !subscriptions.length ? (
        <div className="space-y-2">
          <p role="alert" className="text-destructive text-sm">
            Could not load webhook subscriptions.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void list.refetch()}
          >
            Try again
          </Button>
        </div>
      ) : subscriptions.length === 0 ? (
        <p className="border-border text-muted-foreground rounded-lg border p-4 text-sm">
          Add an endpoint and choose which events it should receive.
        </p>
      ) : (
        <ul className="border-border divide-border divide-y rounded-lg border">
          {subscriptions.map((row) => (
            <li key={row.id} className="min-w-0 space-y-3 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h3 className="min-w-0 text-sm font-semibold break-all">
                  {endpointLabel(row.url)}
                </h3>
                <Badge variant={row.active ? "success" : "outline"}>
                  {row.active ? "Active" : "Paused"}
                </Badge>
              </div>
              <p className="text-muted-foreground text-xs">
                {webhookEventTypes
                  .filter((type) => row.events.includes(type))
                  .map((type) => webhookEventLabels[type])
                  .join(" · ")}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-expanded={selected === row.id}
                  onClick={() =>
                    setSelected(selected === row.id ? null : row.id)
                  }
                >
                  {selected === row.id ? "Hide history" : "Delivery history"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => void toggleSubscription(row.id, !row.active)}
                >
                  {row.active ? "Pause" : "Activate"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={(event) => {
                    opener.current = event.currentTarget;
                    openDialog({ kind: "rotate", id: row.id });
                  }}
                >
                  Rotate secret
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={(event) => {
                    opener.current = event.currentTarget;
                    openDialog({ kind: "delete", id: row.id });
                  }}
                >
                  Delete
                </Button>
              </div>
              {selected === row.id && (
                <DeliveryHistory
                  key={row.id}
                  subscriptionId={row.id}
                  active={row.active}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      {list.hasNextPage && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={list.isFetchingNextPage}
          onClick={() => void list.fetchNextPage()}
        >
          {list.isFetchingNextPage ? "Loading…" : "Load more webhooks"}
        </Button>
      )}
      <Dialog
        open={dialog !== null}
        onOpenChange={(open) => {
          if (!open) openDialog(null);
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
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => openDialog(null)}
                >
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
                        <legend className="mb-2 text-sm font-medium">
                          Events
                        </legend>
                        {webhookEventTypes.map((type) => (
                          <label
                            key={type}
                            className="flex items-center gap-2 text-sm"
                          >
                            <input
                              type="checkbox"
                              className="accent-primary size-4"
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
                  onClick={() => openDialog(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant={
                    dialog?.kind === "delete" ? "destructive" : "default"
                  }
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
    </section>
  );
}
