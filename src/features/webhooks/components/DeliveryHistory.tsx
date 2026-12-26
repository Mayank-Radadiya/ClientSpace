"use client";

import { useRef } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc/client";
import { webhookEventLabels, webhookEventType } from "../events";

const dateFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

export function DeliveryHistory({
  workspaceOrgId,
  subscriptionId,
  active,
}: {
  workspaceOrgId: string;
  subscriptionId: string;
  active: boolean;
}) {
  const history = trpc.webhooks.history.useInfiniteQuery(
    { workspaceOrgId, subscriptionId },
    {
      getNextPageParam: (last) => last.nextCursor ?? undefined,
      refetchInterval: 5000,
    },
  );
  const retry = trpc.webhooks.retry.useMutation();
  const retrying = useRef(false);
  const rows = history.data?.pages.flatMap((page) => page.items) ?? [];

  async function retryDelivery(id: string) {
    if (retrying.current) return;
    retrying.current = true;
    try {
      await retry.mutateAsync({ id, expectedOrgId: workspaceOrgId });
      await history.refetch();
      toast.success("Delivery queued for retry.");
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "The delivery could not be queued.",
      );
    } finally {
      retrying.current = false;
    }
  }

  return (
    <section
      aria-label="Delivery history"
      className="border-border space-y-3 border-t pt-4"
    >
      <h4 className="text-sm font-semibold">Delivery history</h4>
      {history.isPending ? (
        <div
          role="status"
          className="bg-muted h-16 animate-pulse rounded-md motion-reduce:animate-none"
        >
          <span className="sr-only">Loading deliveries</span>
        </div>
      ) : history.isError && !rows.length ? (
        <div className="space-y-2">
          <p role="alert" className="text-destructive text-sm">
            Could not load delivery history.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void history.refetch()}
          >
            Try again
          </Button>
        </div>
      ) : rows.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          Deliveries will appear here after a subscribed event occurs.
        </p>
      ) : (
        <ul className="divide-border divide-y">
          {rows.map((row) => {
            const event = webhookEventType.safeParse(row.eventType);
            const label = event.success
              ? webhookEventLabels[event.data]
              : row.eventType;
            const scheduled = row.status === "failed" && row.nextRetryAt;
            return (
              <li
                key={row.id}
                className="grid gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_auto]"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-medium">{label}</p>
                    <Badge
                      variant={
                        row.status === "delivered"
                          ? "success"
                          : row.status === "failed"
                            ? scheduled
                              ? "warning"
                              : "error"
                            : "outline"
                      }
                    >
                      {row.status === "delivered"
                        ? "Delivered"
                        : row.status === "pending"
                          ? "Queued"
                          : scheduled
                            ? "Retry scheduled"
                            : "Failed"}
                    </Badge>
                  </div>
                  <p className="text-muted-foreground text-xs tabular-nums">
                    <time dateTime={row.createdAt.toISOString()}>
                      {dateFormat.format(row.createdAt)}
                    </time>
                    {" · "}
                    {row.attemptCount}{" "}
                    {row.attemptCount === 1 ? "attempt" : "attempts"}
                    {row.responseStatus !== null &&
                      ` · HTTP ${row.responseStatus}`}
                  </p>
                  {row.lastError && (
                    <p className="text-muted-foreground text-sm">
                      {row.lastError}
                    </p>
                  )}
                  {scheduled && (
                    <p className="text-muted-foreground text-xs tabular-nums">
                      Next attempt{" "}
                      <time dateTime={scheduled.toISOString()}>
                        {dateFormat.format(scheduled)}
                      </time>
                    </p>
                  )}
                </div>
                {active && row.status === "failed" && !row.nextRetryAt && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={retry.isPending}
                    aria-label={`Retry ${label}`}
                    onClick={() => void retryDelivery(row.id)}
                  >
                    Retry delivery
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {history.hasNextPage && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={history.isFetchingNextPage}
          onClick={() => void history.fetchNextPage()}
        >
          {history.isFetchingNextPage ? "Loading…" : "Load more deliveries"}
        </Button>
      )}
      {history.isError && rows.length > 0 && (
        <p role="status" className="text-destructive text-sm">
          Could not refresh delivery history.
        </p>
      )}
    </section>
  );
}
