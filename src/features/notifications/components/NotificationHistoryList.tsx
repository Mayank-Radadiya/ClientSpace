"use client";

import { useState } from "react";
import { keepPreviousData } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { trpc, type RouterOutputs } from "@/trpc/client";
import { Bell, CheckCheck } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { NotificationItem } from "./NotificationItem";

const PAGE_SIZE = 20;

type GetNotificationsOutput = RouterOutputs["activity"]["getNotifications"];

export function NotificationHistoryList({
  initialData,
}: {
  initialData?: GetNotificationsOutput;
}) {
  const router = useRouter();
  const [page, setPage] = useState(0);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const utils = trpc.useUtils();

  const queryInput = { limit: PAGE_SIZE, offset: page * PAGE_SIZE };

  const { data, isLoading, isFetching, isError, refetch } =
    trpc.activity.getNotifications.useQuery(queryInput, {
      initialData: page === 0 ? initialData : undefined,
      placeholderData: keepPreviousData,
    });

  const markRead = trpc.activity.markRead.useMutation({
    onSettled: async () => {
      await utils.activity.getNotifications.invalidate();
    },
  });

  const markAllRead = trpc.activity.markAllRead.useMutation({
    onSettled: async () => {
      await utils.activity.getNotifications.invalidate();
    },
  });

  const notifications = data?.notifications ?? [];
  const visible = unreadOnly
    ? notifications.filter((item) => !item.read)
    : notifications;
  const total = data?.total ?? 0;
  const unreadCount = data?.unreadCount ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const panelClass = "bg-card rounded-xl border shadow-(--shadow-panel)";
  const filterClass =
    "rounded-full border border-transparent aria-pressed:border-control aria-pressed:bg-muted pointer-coarse:min-h-11 pointer-coarse:min-w-11";

  return (
    <section
      className="min-w-0 space-y-4"
      aria-labelledby="notifications-title"
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1
          id="notifications-title"
          className="text-2xl font-semibold tracking-tight"
        >
          Notifications
        </h1>
        {!isError && unreadCount > 0 ? (
          <Button
            variant="outline"
            className="border-control hover:border-accent-blue pointer-coarse:min-h-11"
            disabled={markAllRead.isPending}
            onClick={() => markAllRead.mutate()}
          >
            <CheckCheck aria-hidden />
            {markAllRead.isPending ? "Marking as read…" : "Mark all as read"}
          </Button>
        ) : null}
      </header>
      <div
        role="group"
        aria-label="Filter notifications"
        className="flex flex-wrap gap-2"
      >
        <Button
          size="sm"
          variant="ghost"
          className={filterClass}
          aria-pressed={!unreadOnly}
          onClick={() => setUnreadOnly(false)}
        >
          All
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className={filterClass}
          aria-pressed={unreadOnly}
          onClick={() => setUnreadOnly(true)}
        >
          Unread{" "}
          {unreadCount > 0 && (
            <span className="text-link tabular-nums">{unreadCount}</span>
          )}
        </Button>
      </div>
      {markAllRead.isError && (
        <p
          role="alert"
          className="text-danger bg-danger-soft rounded-md border p-3 text-sm"
        >
          Couldn’t mark all notifications as read. Try again.
        </p>
      )}
      {markRead.isError && (
        <p
          role="alert"
          className="text-danger bg-danger-soft rounded-md border p-3 text-sm"
        >
          Couldn’t mark this notification as read. Open it again to retry.
        </p>
      )}

      {isLoading && !data ? (
        <div
          role="status"
          aria-label="Loading notifications"
          className={cn(panelClass, "divide-y")}
        >
          {[1, 2, 3].map((row) => (
            <div className="flex gap-3 p-3" key={row}>
              <Skeleton className="size-8 shrink-0" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            </div>
          ))}
        </div>
      ) : isError ? (
        <div role="alert" className={cn(panelClass, "space-y-3 p-6 text-sm")}>
          <p>Couldn’t load notifications.</p>
          <Button
            variant="outline"
            className="border-control hover:border-accent-blue pointer-coarse:min-h-11"
            onClick={() => refetch()}
            disabled={isFetching}
          >
            Try again
          </Button>
        </div>
      ) : visible.length === 0 ? (
        <div
          role="status"
          className={cn(panelClass, "flex items-start gap-3 p-4 sm:p-5")}
        >
          <span className="bg-muted text-muted-foreground grid size-9 shrink-0 place-items-center rounded-md border">
            <Bell className="size-4" aria-hidden />
          </span>
          <div>
            <p className="text-sm font-medium">
              {unreadOnly
                ? "No unread notifications on this page"
                : "You’re all caught up"}
            </p>
            <p className="text-muted-foreground mt-1 text-sm">
              {unreadOnly
                ? "View all notifications or check another page if available."
                : "Workspace notifications will appear here."}
            </p>
          </div>
        </div>
      ) : (
        <ul
          aria-label="Notification history"
          aria-busy={isFetching}
          className={cn(panelClass, "divide-y overflow-hidden")}
        >
          {visible.map((n) => (
            <li key={n.id}>
              <NotificationItem
                id={n.id}
                type={n.type}
                title={n.title}
                body={n.body}
                isRead={n.read}
                createdAt={n.createdAt}
                onClick={() => {
                  markRead.mutate({ notificationId: n.id });
                  if (n.link) {
                    router.push(n.link);
                  }
                }}
              />
            </li>
          ))}
        </ul>
      )}

      {!isError && total > PAGE_SIZE ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            variant="outline"
            className="border-control hover:border-accent-blue pointer-coarse:min-h-11"
            disabled={page === 0}
            onClick={() => setPage((p) => Math.max(p - 1, 0))}
          >
            Previous
          </Button>
          <p className="text-muted-foreground text-sm whitespace-nowrap tabular-nums">
            Page {page + 1} of {totalPages}
          </p>
          <Button
            variant="outline"
            className="border-control hover:border-accent-blue pointer-coarse:min-h-11"
            disabled={page >= totalPages - 1}
            onClick={() => setPage((p) => Math.min(p + 1, totalPages - 1))}
          >
            Next
          </Button>
        </div>
      ) : null}
    </section>
  );
}
