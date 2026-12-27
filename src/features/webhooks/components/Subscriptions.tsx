"use client";

import { useRef, useState } from "react";
import { Plus, Webhook } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { trpc } from "@/trpc/client";
import { webhookEventLabels, webhookEventTypes } from "../events";
import { DeliveryHistory } from "./DeliveryHistory";
import {
  SubscriptionDialog,
  type SubscriptionDialogIntent,
} from "./SubscriptionDialog";

function endpointLabel(destination: string) {
  try {
    const url = new URL(destination);
    return url.host + (url.pathname === "/" ? "" : url.pathname);
  } catch {
    return "Webhook endpoint";
  }
}

export function Subscriptions({ workspaceOrgId }: { workspaceOrgId: string }) {
  const list = trpc.webhooks.list.useInfiniteQuery(
    { workspaceOrgId },
    {
      getNextPageParam: (last) => last.nextCursor ?? undefined,
    },
  );
  const toggle = trpc.webhooks.toggle.useMutation();
  const [dialog, setDialog] = useState<SubscriptionDialogIntent | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const submitting = useRef(false);
  const opener = useRef<HTMLButtonElement | null>(null);
  const busy = toggle.isPending || dialog !== null;
  const subscriptions = list.data?.pages.flatMap((page) => page.items) ?? [];

  function openDialog(next: SubscriptionDialogIntent) {
    if (!submitting.current) setDialog(next);
  }

  async function toggleSubscription(id: string, active: boolean) {
    if (submitting.current) return;
    submitting.current = true;
    try {
      await toggle.mutateAsync({ id, active, expectedOrgId: workspaceOrgId });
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

  return (
    <section aria-labelledby="outbound-webhooks-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2
            id="outbound-webhooks-heading"
            className="text-foreground text-base font-semibold"
          >
            Outbound webhooks
          </h2>
          <p className="text-muted-foreground text-xs">
            Signed HTTPS callbacks for invoices, files, and client approvals.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          disabled={busy || list.isError}
          onClick={(event) => {
            opener.current = event.currentTarget;
            openDialog({ kind: "create" });
          }}
          className="pointer-coarse:min-h-11"
        >
          <Plus className="size-4" aria-hidden="true" />
          Add webhook
        </Button>
      </div>

      {list.isPending ? (
        <div
          role="status"
          className="border-border bg-card space-y-3 rounded-xl border p-5 shadow-(--shadow-panel)"
        >
          <div className="flex items-center justify-between gap-3">
            <Skeleton className="h-4 w-56" />
            <Skeleton className="h-5 w-16 rounded-full" />
          </div>
          <Skeleton className="h-3.5 w-72" />
          <div className="flex gap-2">
            <Skeleton className="h-8 w-28" />
            <Skeleton className="h-8 w-20" />
          </div>
          <span className="sr-only">Loading subscriptions</span>
        </div>
      ) : list.isError && !subscriptions.length ? (
        <div className="border-danger/30 bg-danger-soft/40 space-y-3 rounded-xl border p-5">
          <p role="alert" className="text-danger text-sm">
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
        <div className="border-border bg-muted/25 flex flex-col items-start gap-3 rounded-xl border border-dashed p-6 sm:flex-row sm:items-center">
          <span className="bg-muted text-muted-foreground flex size-10 shrink-0 items-center justify-center rounded-lg">
            <Webhook className="size-4" aria-hidden="true" />
          </span>
          <div className="space-y-0.5">
            <p className="text-foreground text-sm font-medium">
              No outbound webhooks yet
            </p>
            <p className="text-muted-foreground text-xs">
              Add an endpoint and choose which events it should receive.
            </p>
          </div>
        </div>
      ) : (
        <ul className="border-border bg-card divide-border divide-y rounded-xl border shadow-(--shadow-panel)">
          {subscriptions.map((row) => (
            <li key={row.id} className="min-w-0 space-y-3.5 p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h3 className="text-foreground min-w-0 font-mono text-sm font-medium break-all">
                  {endpointLabel(row.url)}
                </h3>
                <Badge variant={row.active ? "success" : "outline"}>
                  {row.active ? "Active" : "Paused"}
                </Badge>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {webhookEventTypes
                  .filter((type) => row.events.includes(type))
                  .map((type) => (
                    <Badge key={type} variant="secondary" size="sm">
                      {webhookEventLabels[type]}
                    </Badge>
                  ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-expanded={selected === row.id}
                  onClick={() =>
                    setSelected(selected === row.id ? null : row.id)
                  }
                  className="pointer-coarse:min-h-11"
                >
                  {selected === row.id ? "Hide history" : "Delivery history"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => void toggleSubscription(row.id, !row.active)}
                  className="pointer-coarse:min-h-11"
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
                  className="pointer-coarse:min-h-11"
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
                  className="text-danger hover:bg-danger-soft hover:text-danger pointer-coarse:min-h-11"
                >
                  Delete
                </Button>
              </div>
              {selected === row.id && (
                <DeliveryHistory
                  key={row.id}
                  workspaceOrgId={workspaceOrgId}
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
      <SubscriptionDialog
        intent={dialog}
        opener={opener}
        workspaceOrgId={workspaceOrgId}
        onClose={() => setDialog(null)}
        onChanged={(removedId) => {
          if (removedId)
            setSelected((current) => (current === removedId ? null : current));
          void list.refetch();
        }}
      />
    </section>
  );
}
