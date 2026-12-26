"use client";

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from "react";
import { useTheme } from "next-themes";
import { MessageSquare, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Toaster } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";
import { geistSans } from "@/lib/fonts";
import { trpc } from "@/lib/trpc/client";
import type { MessagingWorkspace } from "../schemas";
import { NewThreadDialog } from "./NewThreadDialog";
import { ThreadList } from "./ThreadList";
import { ThreadView } from "./ThreadView";
import styles from "./messages.module.css";

function channelLuminance(channel: number) {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function portalAccent(dark: boolean): string | undefined {
  const theme = getComputedStyle(document.documentElement);
  const color = theme
    .getPropertyValue(dark ? "--portal-accent-dark" : "--portal-accent")
    .trim();
  if (!CSS.supports("color", color)) return;

  // Resolve supported brand color formats to sRGB and keep the fixed label color legible.
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const context = canvas.getContext("2d");
  if (!context) return;
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  const [red = 0, green = 0, blue = 0, alpha] = context.getImageData(
    0,
    0,
    1,
    1,
  ).data;
  const luminance =
    0.2126 * channelLuminance(red) +
    0.7152 * channelLuminance(green) +
    0.0722 * channelLuminance(blue);
  const contrast = dark
    ? (luminance + 0.05) / (channelLuminance(20) + 0.05)
    : 1.05 / (luminance + 0.05);
  if (alpha === 255 && contrast >= 4.5) return color;
}

export function MessagesInbox({
  portal,
  initialThread,
  workspace,
}: {
  portal: boolean;
  initialThread?: string;
  workspace: MessagingWorkspace;
}) {
  const [active, setActive] = useState(initialThread);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState("");
  const [creating, setCreating] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);
  const threadHeading = useRef<HTMLHeadingElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const utils = trpc.useUtils();
  const list = trpc.messages.listThreads.useInfiniteQuery(
    { search, unreadOnly, workspace },
    {
      getNextPageParam: (page) => page.nextCursor ?? undefined,
      refetchOnMount: "always",
      refetchInterval: 30_000,
    },
  );
  const { resolvedTheme } = useTheme();
  const [brand, setBrand] = useState<string>();
  useEffect(() => {
    if (!portal || !resolvedTheme) return;
    const frame = requestAnimationFrame(() =>
      setBrand(portalAccent(resolvedTheme === "dark")),
    );
    return () => cancelAnimationFrame(frame);
  }, [portal, resolvedTheme, workspace.orgId]);

  const accent = brand
    ? ({ "--message-brand-accent": brand } as CSSProperties)
    : undefined;

  function selectThread(id: string) {
    setActive(id);
    requestAnimationFrame(() => threadHeading.current?.focus());
  }

  function closeThread() {
    setActive(undefined);
    requestAnimationFrame(() => searchInput.current?.focus());
  }

  function startConversation() {
    returnFocus.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setCreating(true);
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearch(draft.trim());
  }

  return (
    <section
      className={cn(geistSans.className, styles.inbox, "min-w-0 space-y-4")}
      style={accent}
      aria-labelledby="messages-title"
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1
          id="messages-title"
          className="text-[28px] font-semibold tracking-tight"
        >
          Messages
        </h1>
        <Button className={styles.accent} onClick={startConversation}>
          <Plus aria-hidden /> New message
        </Button>
      </header>

      <div className="bg-card grid h-[max(27rem,calc(100dvh-12rem))] min-w-0 overflow-hidden rounded-[10px] border lg:grid-cols-[minmax(15rem,20rem)_minmax(0,1fr)]">
        <div
          className={cn(
            "min-h-0 min-w-0 flex-col lg:flex lg:border-r",
            active ? "hidden" : "flex",
          )}
        >
          <div className="space-y-2 border-b p-3">
            <form role="search" onSubmit={submitSearch} className="flex gap-2">
              <label className="sr-only" htmlFor="message-search">
                Search conversations
              </label>
              <Input
                id="message-search"
                ref={searchInput}
                className="min-w-0"
                placeholder="Search conversations"
                value={draft}
                maxLength={160}
                onChange={(event) => {
                  setDraft(event.target.value);
                  if (!event.target.value) setSearch("");
                }}
              />
              <Button
                variant="outline"
                size="icon"
                type="submit"
                aria-label="Search"
              >
                <Search aria-hidden />
              </Button>
            </form>
            <div
              className="flex gap-1"
              aria-label="Filter conversations"
              role="group"
            >
              <Button
                size="sm"
                variant={!unreadOnly ? "secondary" : "ghost"}
                aria-pressed={!unreadOnly}
                onClick={() => setUnreadOnly(false)}
              >
                All
              </Button>
              <Button
                size="sm"
                variant={unreadOnly ? "secondary" : "ghost"}
                aria-pressed={unreadOnly}
                onClick={() => setUnreadOnly(true)}
              >
                Unread
              </Button>
            </div>
          </div>
          <ThreadList
            query={list}
            activeId={active}
            portal={portal}
            filtered={Boolean(search || unreadOnly)}
            onSelect={selectThread}
            onCreate={startConversation}
          />
        </div>
        <div
          className={cn(
            "min-h-0 min-w-0 flex-col lg:flex",
            active ? "flex" : "hidden",
          )}
        >
          {active ? (
            <ThreadView
              key={active}
              id={active}
              workspace={workspace}
              heading={threadHeading}
              onBack={closeThread}
            />
          ) : (
            <div className="text-muted-foreground flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-sm">
              <MessageSquare className="size-6" aria-hidden />
              <p>Select a conversation to read and reply.</p>
            </div>
          )}
        </div>
      </div>

      {portal && <Toaster closeButton />}
      {creating && (
        <NewThreadDialog
          portal={portal}
          accent={accent}
          workspace={workspace}
          onClose={() => setCreating(false)}
          onRestoreFocus={() => returnFocus.current ?? threadHeading.current}
          onCreate={(id) => {
            returnFocus.current = null;
            setCreating(false);
            setDraft("");
            setSearch("");
            setUnreadOnly(false);
            void utils.messages.listThreads.invalidate();
            selectThread(id);
          }}
        />
      )}
    </section>
  );
}
