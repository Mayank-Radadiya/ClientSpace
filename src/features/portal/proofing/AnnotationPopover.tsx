"use client";

import { useEffect, useRef, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { AnimatePresence, motion } from "motion/react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  MessageSquare,
  Send,
  X,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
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

  // Quadrant-aware anchoring: If in right/bottom parts, show left/above.
  const isRightHalf = x > 50;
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
      className="bg-background/90 absolute z-50 flex w-[280px] flex-col rounded-xl border border-white/20 p-3 shadow-xl backdrop-blur-md transition-all duration-200"
      style={{
        top: isBottomHalf ? undefined : `${y}%`,
        bottom: isBottomHalf ? `${100 - y}%` : undefined,
        left: isRightHalf ? undefined : `${x}%`,
        right: isRightHalf ? `${100 - x}%` : undefined,
        transform: `translate(${isRightHalf ? "-12px" : "12px"}, ${isBottomHalf ? "-12px" : "12px"})`,
      }}
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        <textarea
          ref={textareaRef}
          maxLength={MAX_PROOFING_BODY_LENGTH}
          className="border-border bg-background/50 placeholder:text-muted-foreground w-full resize-none rounded-lg border px-3 py-2 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none"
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
            className="bg-blue-600 font-medium text-white shadow-sm transition-all hover:bg-blue-700"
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
  currentUserId,
  currentUserRole,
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
      {/* Dim overlay over the canvas (10% black) */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="absolute inset-0 z-40 bg-black/10 backdrop-blur-[1px]"
      />

      {/* Drawer Container */}
      <motion.div
        initial={{ x: 320 }}
        animate={{ x: 0 }}
        exit={{ x: 320 }}
        transition={{ type: "spring", damping: 25, stiffness: 220 }}
        className="border-border bg-background absolute top-0 right-0 bottom-0 z-50 flex w-[320px] flex-col border-l shadow-2xl"
      >
        {/* Header */}
        <div className="border-border bg-muted/20 flex items-center justify-between border-b px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-500 text-[11px] font-bold text-white ring-2 ring-white">
              {annotation.metadata?.pinNumber}
            </span>
            <span className="text-sm font-semibold">Feedback Thread</span>
          </div>
          <div className="flex items-center gap-1.5">
            {isAgency && !annotation.resolved && (
              <Button
                variant="outline"
                size="xs"
                className="gap-1 border-emerald-200/50 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/20"
                onClick={onResolve}
              >
                <Check className="h-3 w-3" />
                Resolve
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={onClose}
              className="text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Chronological Message Feed */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {/* Main Original Comment */}
          <div className="flex gap-2">
            <Avatar className="ring-border h-7 w-7 ring-1">
              <AvatarImage src={annotation.author.avatarUrl ?? ""} />
              <AvatarFallback className="bg-blue-100 text-[10px] font-medium text-blue-800">
                {initials(annotation.author.name, annotation.author.email)}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate text-xs font-semibold">
                  {annotation.author.name || annotation.author.email}
                </span>
                {annotation.author.role === "client" ? (
                  <span className="bg-muted py-0.2 text-muted-foreground rounded px-1 text-[9px] font-medium uppercase">
                    Client
                  </span>
                ) : (
                  <span className="py-0.2 rounded bg-blue-50 px-1 text-[9px] font-medium text-blue-600 uppercase dark:bg-blue-950/50 dark:text-blue-400">
                    Agency
                  </span>
                )}
              </div>
              <p className="text-muted-foreground mt-0.5 text-[11px]">
                {formatCommentTime(annotation.createdAt)}
              </p>
              <p className="text-foreground mt-1.5 text-sm leading-relaxed whitespace-pre-wrap">
                {annotation.body}
              </p>
            </div>
          </div>

          {/* Replies */}
          {annotation.replies && annotation.replies.length > 0 && (
            <div className="border-muted/80 mt-4 ml-3 space-y-4 border-l-2 pl-3">
              {annotation.replies.map((reply) => (
                <div key={reply.id} className="flex gap-2">
                  <Avatar className="ring-border h-6 w-6 ring-1">
                    <AvatarImage src={reply.author.avatarUrl ?? ""} />
                    <AvatarFallback className="bg-muted text-[9px] font-semibold">
                      {initials(reply.author.name, reply.author.email)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-semibold">
                        {reply.author.name || reply.author.email}
                      </span>
                      {reply.author.role === "client" ? (
                        <span className="bg-muted py-0.2 text-muted-foreground rounded px-1 text-[8px] font-medium uppercase">
                          Client
                        </span>
                      ) : (
                        <span className="py-0.2 rounded bg-blue-50 px-1 text-[8px] font-medium text-blue-600 uppercase dark:bg-blue-950/50">
                          Agency
                        </span>
                      )}
                    </div>
                    <p className="text-muted-foreground text-[10px]">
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
        <div className="border-border bg-muted/5 border-t p-3">
          <form onSubmit={handleSendReply} className="flex items-center gap-2">
            <textarea
              maxLength={MAX_PROOFING_BODY_LENGTH}
              className="border-border bg-background placeholder:text-muted-foreground max-h-[72px] min-h-[36px] flex-1 resize-none rounded-lg border px-3 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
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
              className="shrink-0 rounded-lg bg-blue-600 text-white shadow-sm hover:bg-blue-700"
              disabled={!replyText.trim() || isSubmitting}
            >
              <Send className="h-3.5 w-3.5" />
            </Button>
          </form>
        </div>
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
  const [isOpen, setIsOpen] = useState(false);
  const [resolvedExpanded, setResolvedExpanded] = useState(false);

  return (
    <div className="border-border bg-muted/10 flex h-full w-64 shrink-0 flex-col gap-3 overflow-y-auto border-r p-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold tracking-tight">Annotations</h3>
        <span className="flex h-5 items-center justify-center rounded-full bg-amber-500/10 px-2 text-[10px] font-bold text-amber-700 dark:text-amber-400">
          {openCount} Open
        </span>
      </div>

      {/* Unresolved feed */}
      <div className="flex-1 space-y-2">
        {annotations.length === 0 ? (
          <p className="text-muted-foreground p-4 text-center text-xs italic">
            No active pins on this file.
          </p>
        ) : (
          annotations.map((ann) => (
            <button
              key={ann.id}
              onClick={() => onSelectPin(ann.id, ann.metadata?.page ?? null)}
              className="border-border bg-background hover:bg-muted/40 group flex w-full gap-2.5 rounded-lg border p-2.5 text-left transition-all"
            >
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-500 text-[10px] font-bold text-white transition-all group-hover:scale-105">
                {ann.metadata?.pinNumber}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-foreground truncate text-xs font-semibold">
                    {ann.author.name || ann.author.email}
                  </span>
                  {ann.metadata?.page && (
                    <span className="bg-muted py-0.1 text-muted-foreground shrink-0 rounded px-1 text-[9px] font-medium">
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
            onClick={() => setResolvedExpanded(!resolvedExpanded)}
            className="text-muted-foreground hover:text-foreground flex w-full items-center justify-between py-1 text-left text-xs font-medium"
          >
            <div className="flex items-center gap-1">
              {resolvedExpanded ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
              <span>Resolved ({resolvedAnnotations.length})</span>
            </div>
          </button>

          {resolvedExpanded && (
            <div className="mt-2 max-h-36 space-y-1.5 overflow-y-auto">
              {resolvedAnnotations.map((ann) => (
                <div
                  key={ann.id}
                  className="border-border bg-muted/20 flex w-full gap-2 rounded border border-dashed p-2 opacity-60"
                >
                  <span className="bg-muted-foreground flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full text-[9px] font-bold text-white">
                    {ann.metadata?.pinNumber}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-muted-foreground truncate text-[10px] font-semibold">
                      {ann.author.name || ann.author.email}
                    </p>
                    <p className="text-muted-foreground line-clamp-1 truncate text-[10px]">
                      {ann.body}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
