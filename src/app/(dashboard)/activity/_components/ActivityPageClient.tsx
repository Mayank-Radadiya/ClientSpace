"use client";

import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { trpc } from "@/trpc/client";
import { ActivityTimeline } from "@/features/activity/components/ActivityTimeline";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

const eventTypes = [
  ["project", "Projects"],
  ["asset", "Files"],
  ["invoice", "Invoices"],
  ["comment", "Comments"],
  ["client", "Clients"],
  ["milestone", "Milestones"],
  ["contract", "Contracts"],
];

export function ActivityPageClient() {
  const [eventType, setEventType] = useState("all");
  const { data, isLoading, error, refetch, isRefetching } =
    trpc.activity.getActivityLogs.useQuery({ limit: 50 });
  const items = data?.logs ?? [];
  const total = data?.total ?? items.length;
  const filtered = eventType !== "all";
  const visible = filtered
    ? items.filter((item) => {
        const event =
          (typeof item.metadata?.event === "string"
            ? item.metadata.event
            : item.eventType) ?? "";
        return (
          event.startsWith(`${eventType}.`) || event.startsWith(`${eventType}_`)
        );
      })
    : items;

  return (
    <section
      className="mx-auto max-w-4xl min-w-0 space-y-4"
      aria-labelledby="activity-title"
    >
      <header>
        <h1
          id="activity-title"
          className="text-2xl font-semibold tracking-tight"
        >
          Activity
        </h1>
        {isLoading ? (
          <Skeleton className="mt-2 h-4 w-48 max-w-full" />
        ) : (
          !error && (
            <p className="text-muted-foreground mt-1 text-sm tabular-nums">
              {total} {total === 1 ? "event" : "events"} across your workspace
            </p>
          )
        )}
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-medium">
          Recent events
          <select
            className="border-control bg-card transition-control hover:border-accent-blue h-9 rounded-md border px-2 text-sm shadow-(--shadow-control) pointer-coarse:min-h-11"
            value={eventType}
            onChange={(event) => setEventType(event.target.value)}
          >
            <option value="all">All event types</option>
            {eventTypes.map(([value, label]) => (
              <option value={value} key={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <Button
          variant="outline"
          onClick={() => void refetch()}
          disabled={isLoading || isRefetching}
          className="border-control hover:border-accent-blue pointer-coarse:min-h-11"
        >
          <RefreshCw aria-hidden />
          {isRefetching ? "Refreshing…" : "Refresh"}
        </Button>
      </div>

      {isLoading ? (
        <div
          role="status"
          aria-label="Loading activity"
          className="bg-card space-y-3 rounded-xl border p-4 shadow-(--shadow-panel) sm:p-5"
        >
          <Skeleton className="mb-4 h-3.5 w-24" />
          {[1, 2, 3].map((row) => (
            <div className="flex gap-3 py-2" key={row}>
              <Skeleton className="size-8 shrink-0" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-3 w-1/3" />
              </div>
            </div>
          ))}
        </div>
      ) : error ? (
        <div
          role="alert"
          className="bg-card space-y-2 rounded-xl border p-5 shadow-(--shadow-panel)"
        >
          <p className="text-danger text-sm font-medium">
            Couldn’t load activity.
          </p>
          <p className="text-muted-foreground text-sm">{error.message}</p>
          <Button
            variant="outline"
            onClick={() => void refetch()}
            disabled={isRefetching}
            className="border-control hover:border-accent-blue pointer-coarse:min-h-11"
          >
            Retry
          </Button>
        </div>
      ) : (
        <ActivityTimeline
          items={visible}
          showProject
          maxHeight="none"
          workspaceFeed
          filtered={filtered && items.length > 0}
        />
      )}
    </section>
  );
}
