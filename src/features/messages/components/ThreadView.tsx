"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type RefObject,
} from "react";
import { format } from "date-fns";
import { ChevronLeft, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/trpc/client";
import { cn } from "@/lib/utils";
import { MAX_MESSAGE_LENGTH, type MessagingWorkspace } from "../schemas";
import { MessageText } from "./MessageText";
import { ThreadSkeleton } from "./MessagesSkeleton";

function isThreadUnavailable(code?: string) {
  return (
    code === "FORBIDDEN" || code === "UNAUTHORIZED" || code === "NOT_FOUND"
  );
}

export function ThreadView({
  id,
  workspace,
  heading,
  onBack,
  onUnavailable,
}: {
  id: string;
  workspace: MessagingWorkspace;
  heading: RefObject<HTMLHeadingElement | null>;
  onBack: () => void;
  onUnavailable: (id: string) => void;
}) {
  const [body, setBody] = useState("");
  const viewport = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const scrolled = useRef(false);
  const shouldFollow = useRef(false);
  const lastMarked = useRef<string>(undefined);
  const utils = trpc.useUtils();
  const query = trpc.messages.getThread.useInfiniteQuery(
    { threadId: id, workspace },
    {
      getNextPageParam: (page) => page.nextCursor ?? undefined,
      refetchOnMount: "always",
      refetchInterval: 20_000,
      retry: (failureCount, error) =>
        !isThreadUnavailable(error.data?.code) && failureCount < 3,
    },
  );
  const { mutate: mark, isError: markFailed } =
    trpc.messages.markThreadRead.useMutation({
      onSuccess: () => {
        void utils.messages.listThreads.invalidate();
      },
      onError: () => {
        lastMarked.current = undefined;
      },
    });
  const send = trpc.messages.sendMessage.useMutation({
    onSuccess: async () => {
      setBody("");
      shouldFollow.current = true;
      toast.success("Message sent.");
      await Promise.all([
        utils.messages.listThreads.invalidate(),
        query.refetch(),
      ]);
    },
  });
  const accessLost = isThreadUnavailable(query.error?.data?.code);
  useEffect(() => {
    if (accessLost) onUnavailable(id);
  }, [accessLost, id, onUnavailable]);

  const page = accessLost ? undefined : query.data?.pages[0];
  const newest = page?.items[0]?.id;
  const ready = Boolean(page);

  useEffect(() => {
    if (
      !ready ||
      !viewport.current ||
      (scrolled.current && !shouldFollow.current)
    )
      return;
    viewport.current.scrollTop = viewport.current.scrollHeight;
    scrolled.current = true;
    shouldFollow.current = false;
  }, [ready, newest]);

  useEffect(() => {
    if (!newest || !end.current || !viewport.current) return;
    // Only advance the read cursor after the newest displayed message is in view.
    let seen = false;
    function markVisible() {
      if (
        !newest ||
        !seen ||
        document.visibilityState !== "visible" ||
        lastMarked.current === newest
      )
        return;
      lastMarked.current = newest;
      mark({ threadId: id, messageId: newest, workspace });
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        seen = Boolean(entry?.isIntersecting);
        markVisible();
      },
      { root: viewport.current },
    );
    observer.observe(end.current);
    document.addEventListener("visibilitychange", markVisible);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", markVisible);
    };
  }, [id, mark, newest, workspace]);

  const items = query.data?.pages.flatMap((part) => part.items).reverse() ?? [];
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (body.trim() && !send.isPending)
      send.mutate({ threadId: id, body, workspace });
  }

  function loadEarlier() {
    const list = viewport.current;
    if (!list) return;
    const first = list.querySelector("li");
    const previous = first?.getBoundingClientRect().top;
    void query.fetchNextPage().then(() => {
      requestAnimationFrame(() => {
        if (first && previous !== undefined)
          list.scrollTop += first.getBoundingClientRect().top - previous;
      });
    });
  }

  return (
    <>
      <header className="flex min-h-15 items-center gap-2 border-b px-3 py-2 sm:px-4">
        <Button
          size="icon"
          variant="outline"
          onClick={onBack}
          aria-label="Back to conversations"
        >
          <ChevronLeft aria-hidden />
        </Button>
        <h2
          ref={heading}
          tabIndex={-1}
          className="min-w-0 truncate text-base font-semibold"
        >
          {page?.thread.subject ?? "Conversation"}
        </h2>
      </header>

      <div
        ref={viewport}
        className="min-h-0 flex-1 overflow-y-auto focus-visible:-outline-offset-2"
        aria-label="Messages in this conversation"
        tabIndex={0}
      >
        {query.isPending && <ThreadSkeleton />}
        {query.isError && !accessLost && (
          <div role="alert" className="space-y-2 p-4 text-sm">
            <p>Couldn’t load messages.</p>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void query.refetch()}
            >
              Retry
            </Button>
          </div>
        )}
        {page && (
          <div className="p-4 sm:p-5">
            {query.hasNextPage && (
              <Button
                className="mx-auto mb-4 flex"
                size="sm"
                variant="outline"
                disabled={query.isFetchingNextPage}
                onClick={loadEarlier}
              >
                {query.isFetchingNextPage
                  ? "Loading…"
                  : "Load earlier messages"}
              </Button>
            )}
            <ol className="space-y-4">
              {items.map((message) => {
                const date = new Date(message.createdAt);
                return (
                  <li
                    key={message.id}
                    className={cn(
                      "flex flex-col gap-1",
                      message.isMine ? "items-end" : "items-start",
                    )}
                  >
                    <div className="text-muted-foreground flex flex-wrap gap-x-2 text-xs">
                      <span className="font-medium">
                        {message.isMine
                          ? "You"
                          : message.senderRole === "team"
                            ? "Agency team"
                            : "Client"}
                      </span>
                      <time
                        dateTime={date.toISOString()}
                        className="whitespace-nowrap tabular-nums"
                      >
                        {format(date, "MMM d, h:mm a")}
                      </time>
                    </div>
                    <div
                      className={cn(
                        "max-w-[min(100%,38rem)] rounded-xl border px-3 py-2.5 text-sm leading-relaxed",
                        message.isMine
                          ? "bg-muted rounded-tr-sm"
                          : "bg-background rounded-tl-sm",
                      )}
                    >
                      <MessageText body={message.body} />
                    </div>
                  </li>
                );
              })}
            </ol>
            <div ref={end} className="h-px" aria-hidden />
          </div>
        )}
      </div>
      {page && (
        <form
          onSubmit={submit}
          className="space-y-2 border-t p-3 sm:px-5 sm:py-4"
        >
          {markFailed && newest && (
            <p role="alert" className="text-sm">
              Couldn’t update unread status.{" "}
              <button
                type="button"
                className="text-link focus-visible:outline-ring rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                onClick={() =>
                  mark({ threadId: id, messageId: newest, workspace })
                }
              >
                Retry
              </button>
            </p>
          )}
          <label htmlFor="message-reply" className="sr-only">
            Reply
          </label>
          <Textarea
            id="message-reply"
            placeholder="Write a reply…"
            value={body}
            maxLength={MAX_MESSAGE_LENGTH}
            disabled={send.isPending}
            onChange={(event) => setBody(event.target.value)}
            className="[&_textarea]:max-h-28 [&_textarea]:min-h-16 [&_textarea]:resize-y"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            {send.isError ? (
              <p className="text-destructive text-xs" role="alert">
                {send.error.data?.code === "TOO_MANY_REQUESTS"
                  ? "Please wait a minute before sending again."
                  : "Couldn’t send your message. Try again."}
              </p>
            ) : (
              <span className="text-muted-foreground text-xs tabular-nums">
                {body.length.toLocaleString("en")} / 4,000
              </span>
            )}
            <Button
              className="ml-auto"
              type="submit"
              disabled={!body.trim() || send.isPending}
            >
              <Send aria-hidden /> {send.isPending ? "Sending…" : "Send reply"}
            </Button>
          </div>
        </form>
      )}
    </>
  );
}
