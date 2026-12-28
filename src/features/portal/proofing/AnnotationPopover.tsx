"use client";

import { useEffect, useRef, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { motion } from "motion/react";
import { Check, ChevronDown, ChevronRight, Send, X } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { MAX_PROOFING_BODY_LENGTH, type Annotation } from "./types";

// ─── Utility: User Initials ──────────────────────────────────────────────────
function initials(name: string | null, email: string) {
  const displayName = name || email;
  return displayName
    .split(" ")
    .map((x) => x[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function formatCommentTime(value: string | Date) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Time unavailable"
    : formatDistanceToNow(date, { addSuffix: true });
}

// ─── 1. Inline Comment Input Popover ─────────────────────────────────────────
interface InlinePopoverProps {
  x: number;
  y: number;
  onSave: (body: string) => void;
  onCancel: () => void;
  isSaving: boolean;
}

export function InlinePopover({
  x,
  y,
  onSave,
  onCancel,
  isSaving,
}: InlinePopoverProps) {
  const [body, setBody] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Keep the composer inside the page horizontally, including at fit width on phones.
  const isBottomHalf = y > 60;

  useEffect(() => {
    textareaRef.current?.focus();
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim() || isSaving) return;
    onSave(body.trim());
  };

  return (
    <div
      className="bg-popover border-border transition-popup absolute z-50 flex flex-col rounded-xl border p-3 shadow-(--shadow-popover)"
      style={{
        top: isBottomHalf ? undefined : `${y}%`,
        bottom: isBottomHalf ? `${100 - y}%` : undefined,
        width: "min(280px, calc(100% - 16px))",
        left: `clamp(8px, calc(${x}% - 140px), max(8px, calc(100% - 288px)))`,
        transform: `translateY(${isBottomHalf ? "-12px" : "12px"})`,
      }}
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        <textarea
          ref={textareaRef}
          maxLength={MAX_PROOFING_BODY_LENGTH}
          className="border-input bg-background text-foreground placeholder:text-muted-foreground transition-control focus-visible:border-ring focus-visible:ring-ring/70 focus-visible:ring-offset-background w-full resize-none rounded-lg border px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
          rows={3}
          placeholder="Add a comment..."
          value={body}
          onChange={(e) => setBody(e.target.value)}
          disabled={isSaving}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              handleSubmit(e);
            }
          }}
        />
        <div className="flex items-center justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={onCancel}
            disabled={isSaving}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            size="xs"
            className="font-medium"
            disabled={!body.trim() || isSaving}
          >
            {isSaving ? "Saving..." : "Add Pin"}
          </Button>
        </div>
      </form>
    </div>
  );
}

// ─── 2. Thread Side Panel ─────────────────────────────────────────────────────
interface ThreadSidePanelProps {
  annotation: Annotation | null;
  onClose: () => void;
  onReply: (body: string) => Promise<void>;
  onResolve: () => Promise<void>;
  currentUserId: string;
  currentUserRole: string;
  isAgency: boolean;
}

export function ThreadSidePanel({
  annotation,
  onClose,
  onReply,
  onResolve,
  isAgency,
}: ThreadSidePanelProps) {
  const [replyText, setReplyText] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const repliesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (annotation) {
      repliesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [annotation?.replies?.length, annotation]);

  if (!annotation) return null;

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyText.trim() || isSubmitting) return;
    setIsSubmitting(true);
    try {
      await onReply(replyText.trim());
      setReplyText("");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      {/* Dim overlay over the canvas */}
      <motion.button
        type="button"
        tabIndex={-1}
        aria-label="Close thread"
        initial={{ opacity: 0 }}
        animate={{ opacity: 0.25 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        onClick={onClose}
        className="focus-visible:ring-ring absolute inset-0 z-40 cursor-default bg-(--inv-backdrop) backdrop-blur-[1px] focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
      />

      {/* Drawer Container */}
      <motion.div
        initial={{ x: 320 }}
        animate={{ x: 0 }}
        exit={{ x: 320 }}
        transition={{ type: "spring", damping: 25, stiffness: 220 }}
        className="border-border bg-card absolute top-0 right-0 bottom-0 z-50 flex w-[320px] max-w-full flex-col border-l shadow-(--shadow-popover)"
      >
        {/* Header */}
        <div className="border-border bg-muted/30 flex items-center justify-between border-b px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="portal-accent-bg ring-background flex size-6 items-center justify-center rounded-full text-xs font-semibold tabular-nums ring-2">
              {annotation.metadata?.pinNumber}
            </span>
            <span className="text-foreground text-sm font-semibold">
              Feedback Thread
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {isAgency && !annotation.resolved && (
              <Button
                type="button"
                variant="outline"
                size="xs"
                className="border-success/35 text-success hover:bg-success-soft hover:border-success/50 gap-1"
                onClick={onResolve}
              >
                <Check className="size-3" aria-hidden="true" />
                Resolve
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={onClose}
              aria-label="Close thread"
              className="text-muted-foreground hover:text-foreground"
            >
              <X className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </div>

        {/* Chronological Message Feed */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {/* Main Original Comment */}
          <div className="flex gap-2.5">
            <Avatar className="ring-border size-7 ring-1">
              <AvatarImage src={annotation.author.avatarUrl ?? ""} />
              <AvatarFallback className="bg-accent-blue-soft text-accent-blue text-xs font-medium">
                {initials(annotation.author.name, annotation.author.email)}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="text-foreground truncate text-xs font-semibold">
                  {annotation.author.name || annotation.author.email}
                </span>
                {annotation.author.role === "client" ? (
                  <span className="bg-muted text-muted-foreground rounded px-1.5 py-0.5 text-xs font-medium">
                    Client
                  </span>
                ) : (
                  <span className="bg-accent-blue-soft text-accent-blue rounded px-1.5 py-0.5 text-xs font-medium">
                    Agency
                  </span>
                )}
              </div>
              <p className="text-muted-foreground mt-0.5 text-xs tabular-nums">
                {formatCommentTime(annotation.createdAt)}
              </p>
              <p className="text-foreground mt-1.5 text-sm leading-relaxed whitespace-pre-wrap">
                {annotation.body}
              </p>
            </div>
          </div>

          {/* Replies */}
          {annotation.replies && annotation.replies.length > 0 && (
            <div className="border-border mt-4 ml-3 space-y-4 border-l-2 pl-3">
              {annotation.replies.map((reply) => (
                <div key={reply.id} className="flex gap-2">
                  <Avatar className="ring-border size-6 ring-1">
                    <AvatarImage src={reply.author.avatarUrl ?? ""} />
                    <AvatarFallback className="bg-muted text-muted-foreground text-xs font-semibold">
                      {initials(reply.author.name, reply.author.email)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-foreground truncate text-xs font-semibold">
                        {reply.author.name || reply.author.email}
                      </span>
                      {reply.author.role === "client" ? (
                        <span className="bg-muted text-muted-foreground rounded px-1.5 py-0.5 text-xs font-medium">
                          Client
                        </span>
                      ) : (
                        <span className="bg-accent-blue-soft text-accent-blue rounded px-1.5 py-0.5 text-xs font-medium">
                          Agency
                        </span>
                      )}
                    </div>
                    <p className="text-muted-foreground text-xs tabular-nums">
                      {formatCommentTime(reply.createdAt)}
                    </p>
                    <p className="text-foreground mt-1 text-xs leading-relaxed whitespace-pre-wrap">
                      {reply.body}
                    </p>
                  </div>
                </div>
              ))}
              <div ref={repliesEndRef} />
            </div>
          )}
        </div>

        {/* Reply Footer Input */}
        {!annotation.resolved && (
          <div className="border-border bg-muted/20 border-t p-3">
            <form
              onSubmit={handleSendReply}
              className="flex items-center gap-2"
            >
              <textarea
                maxLength={MAX_PROOFING_BODY_LENGTH}
                className="border-input bg-background text-foreground placeholder:text-muted-foreground transition-control focus-visible:border-ring focus-visible:ring-ring/70 focus-visible:ring-offset-background max-h-[72px] min-h-[36px] flex-1 resize-none rounded-lg border px-3 py-1.5 text-xs focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
                placeholder="Reply to this thread..."
                rows={1}
                value={replyText}
                disabled={isSubmitting}
                onChange={(e) => setReplyText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSendReply(e);
                  }
                }}
              />
              <Button
                type="submit"
                size="icon-xs"
                aria-label="Send reply"
                className="shrink-0"
                disabled={!replyText.trim() || isSubmitting}
              >
                <Send className="size-3.5" aria-hidden="true" />
              </Button>
            </form>
          </div>
        )}
      </motion.div>
    </>
  );
}

// ─── 3. Annotations Sidebar Toggle / Panel ────────────────────────────────────
interface AnnotationsSidebarProps {
  annotations: Annotation[];
  resolvedAnnotations: Annotation[];
  onSelectPin: (id: string, page: number | null) => void;
  openCount: number;
}

export function AnnotationsSidebar({
  annotations,
  resolvedAnnotations,
  onSelectPin,
  openCount,
}: AnnotationsSidebarProps) {
  const [resolvedExpanded, setResolvedExpanded] = useState(false);

  return (
    <div className="border-border bg-sidebar flex max-h-48 w-full shrink-0 flex-col gap-3 overflow-y-auto border-b p-4 md:h-full md:max-h-none md:w-64 md:border-r md:border-b-0">
      <div className="flex items-center justify-between">
        <h3 className="text-foreground text-sm font-semibold tracking-tight">
          Annotations
        </h3>
        <span className="bg-warning-soft text-warning inline-flex h-5 items-center justify-center rounded-full px-2 text-xs font-semibold tabular-nums">
          {openCount} Open
        </span>
      </div>

      {/* Unresolved feed */}
      <div className="flex-1 space-y-2">
        {annotations.length === 0 ? (
          <p className="text-muted-foreground p-4 text-center text-xs">
            No active pins on this file.
          </p>
        ) : (
          annotations.map((ann) => (
            <button
              key={ann.id}
              type="button"
              onClick={() => onSelectPin(ann.id, ann.metadata?.page ?? null)}
              className="border-border bg-card hover:bg-muted/60 hover:border-border-strong transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background group flex w-full gap-2.5 rounded-lg border p-2.5 text-left shadow-(--shadow-control) focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none active:scale-[0.99] pointer-coarse:min-h-11"
            >
              <span className="portal-accent-bg flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums transition-transform duration-150 ease-out group-hover:scale-105">
                {ann.metadata?.pinNumber}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-foreground truncate text-xs font-semibold">
                    {ann.author.name || ann.author.email}
                  </span>
                  {ann.metadata?.page && (
                    <span className="bg-muted text-muted-foreground shrink-0 rounded px-1.5 py-0.5 text-xs font-medium tabular-nums">
                      Pg {ann.metadata.page}
                    </span>
                  )}
                </div>
                <p className="text-muted-foreground mt-1 line-clamp-2 truncate text-xs">
                  {ann.body}
                </p>
              </div>
            </button>
          ))
        )}
      </div>

      {/* Resolved section */}
      {resolvedAnnotations.length > 0 && (
        <div className="border-border mt-auto border-t pt-3">
          <button
            type="button"
            aria-expanded={resolvedExpanded}
            onClick={() => setResolvedExpanded(!resolvedExpanded)}
            className="text-muted-foreground hover:text-foreground transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background flex w-full items-center justify-between rounded-md px-1 py-1 text-left text-xs font-medium focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none active:scale-[0.99] pointer-coarse:min-h-11"
          >
            <div className="flex items-center gap-1 tabular-nums">
              {resolvedExpanded ? (
                <ChevronDown className="size-3.5" aria-hidden="true" />
              ) : (
                <ChevronRight className="size-3.5" aria-hidden="true" />
              )}
              <span>Resolved ({resolvedAnnotations.length})</span>
            </div>
          </button>

          {resolvedExpanded && (
            <div className="mt-2 max-h-36 space-y-1.5 overflow-y-auto">
              {resolvedAnnotations.map((ann) => (
                <button
                  key={ann.id}
                  type="button"
                  onClick={() =>
                    onSelectPin(ann.id, ann.metadata?.page ?? null)
                  }
                  className="border-border bg-muted/30 hover:bg-muted focus-visible:ring-ring flex w-full gap-2 rounded-lg border border-dashed p-2 text-left focus-visible:ring-2 focus-visible:outline-none pointer-coarse:min-h-11"
                >
                  <span className="bg-muted-foreground text-background flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums">
                    {ann.metadata?.pinNumber}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-muted-foreground truncate text-xs font-semibold">
                      {ann.author.name || ann.author.email}
                    </p>
                    <p className="text-muted-foreground line-clamp-1 truncate text-xs">
                      {ann.body}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
