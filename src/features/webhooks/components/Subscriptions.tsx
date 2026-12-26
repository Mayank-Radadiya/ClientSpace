"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc/client";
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
