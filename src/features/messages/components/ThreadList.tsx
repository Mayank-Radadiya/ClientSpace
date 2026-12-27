import { MessageSquare, Search } from "lucide-react";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { RouterOutputs } from "@/trpc/client";
import styles from "./messages.module.css";
import { ThreadListSkeleton } from "./MessagesSkeleton";

export function ThreadList({
  query,
  activeId,
  portal,
  filtered,
  onCreate,
  onSelect,
}: {
  query: {
    data?: { pages: RouterOutputs["messages"]["listThreads"][] };
    isPending: boolean;
    isError: boolean;
    error: { data?: { code?: string } | null } | null;
    hasNextPage: boolean;
    isFetchingNextPage: boolean;
    refetch: () => Promise<unknown>;
    fetchNextPage: () => Promise<unknown>;
  };
  activeId?: string;
  portal: boolean;
  filtered: boolean;
  onCreate: () => void;
  onSelect: (id: string) => void;
}) {
  if (query.isPending) return <ThreadListSkeleton />;
  const denied = query.error?.data?.code;
  if (
    query.isError &&
    (!query.data || denied === "FORBIDDEN" || denied === "UNAUTHORIZED")
  ) {
    return (
      <div className="space-y-2 p-4 text-sm" role="alert">
        <p>Couldn’t load conversations.</p>
        <Button
          size="sm"
          variant="outline"
          onClick={() => void query.refetch()}
        >
          Retry
        </Button>
      </div>
    );
  }
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  if (!items.length) {
    return (
      <div
        className="flex flex-col items-start gap-2 p-4 text-sm"
        role="status"
      >
        <span
          className="bg-muted text-muted-foreground grid size-9 place-items-center rounded-md border"
          aria-hidden
        >
          {filtered ? (
            <Search className="size-4" />
          ) : (
            <MessageSquare className="size-4" />
          )}
        </span>
        <p className="font-medium">
          {filtered ? "No matching conversations" : "No conversations yet"}
        </p>
        {filtered ? (
          <p className="text-muted-foreground">Try another search or filter.</p>
        ) : (
          <Button size="sm" variant="outline" onClick={onCreate}>
            Start a conversation
          </Button>
        )}
      </div>
    );
  }
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <ul className="divide-border divide-y" aria-label="Conversations">
        {items.map((item) => {
          const date = new Date(item.lastMessageAt);
          const label = portal
            ? item.projectName
            : [item.clientName, item.projectName].filter(Boolean).join(" · ");
          return (
            <li key={item.id}>
              <button
                type="button"
                aria-current={activeId === item.id ? "true" : undefined}
                className={cn(
                  "transition-control hover:bg-muted focus-visible:ring-ring min-h-19 w-full border-s-2 border-transparent px-3 py-3 text-left focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset sm:px-4",
                  activeId === item.id && styles.selection,
                )}
                onClick={() => onSelect(item.id)}
              >
                <span className="flex items-start gap-2">
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                    {item.subject}
                  </span>
                  <time
                    dateTime={date.toISOString()}
                    className="text-muted-foreground shrink-0 text-xs whitespace-nowrap tabular-nums"
                  >
                    {format(date, "MMM d")}
                  </time>
                </span>
                {label && (
                  <span className="text-muted-foreground block truncate text-xs">
                    {label}
                  </span>
                )}
                <span className="mt-1 flex items-center gap-2">
                  <span className="text-muted-foreground min-w-0 flex-1 truncate text-sm">
                    {item.preview}
                  </span>
                  {item.unreadCount > 0 && (
                    <span
                      className={cn(
                        "inline-flex shrink-0 items-center gap-1.5 text-xs font-medium whitespace-nowrap tabular-nums",
                      )}
                    >
                      <span className={styles.unreadDot} aria-hidden />
                      {item.unreadCount}
                      <span className="sr-only"> unread</span>
                    </span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {query.isError && (
        <p role="alert" className="px-4 py-2 text-sm">
          Couldn’t refresh conversations.{" "}
          <button
            className="text-link focus-visible:outline-ring rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
            onClick={() => void query.refetch()}
          >
            Retry
          </button>
        </p>
      )}
      {query.hasNextPage && (
        <div className="p-3">
          <Button
            variant="outline"
            size="sm"
            disabled={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
          >
            {query.isFetchingNextPage ? "Loading…" : "Load more conversations"}
          </Button>
        </div>
      )}
    </div>
  );
}
