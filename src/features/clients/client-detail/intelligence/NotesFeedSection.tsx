"use client";

import { useCallback, useRef, useState } from "react";
import { trpc } from "@/trpc/client";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { Pin, PinOff, Edit2, Trash2, Check, X, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatRelative } from "../../utils/formatters";
import { toast } from "sonner";

// ─── Types ────────────────────────────────────────────────────────────────────

interface NoteItem {
  id: string;
  content: string;
  isPinned: boolean;
  createdAt: string;
  updatedAt: string;
  authorId: string;
  authorName: string;
  authorAvatarUrl: string | null;
}

interface NotesFeedSectionProps {
  clientId: string;
  role: "owner" | "admin" | "member" | "client";
}

// ─── Author Avatar ────────────────────────────────────────────────────────────

function AuthorAvatar({
  name,
  avatarUrl,
}: {
  name: string;
  avatarUrl: string | null;
}) {
  const initials = name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  if (avatarUrl) {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        src={avatarUrl}
        alt={name}
        className="h-6 w-6 rounded-full object-cover"
      />
    );
  }
  return (
    <span className="bg-accent-blue-soft text-accent-blue flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold">
      {initials}
    </span>
  );
}

// ─── Note Card ────────────────────────────────────────────────────────────────

interface NoteCardProps {
  note: NoteItem;
  role: "owner" | "admin" | "member" | "client";
  currentUserId?: string;
  onEdit: (id: string, content: string) => void;
  onDelete: (id: string) => void;
  onTogglePin: (id: string) => void;
  isUpdating: boolean;
}

function NoteCard({
  note,
  role,
  currentUserId,
  onEdit,
  onDelete,
  onTogglePin,
  isUpdating,
}: NoteCardProps) {
  const [editing, setEditing] = useState(false);
  const [editContent, setEditContent] = useState(note.content);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const reducedMotion = useReducedMotion();

  const canEdit =
    role === "owner" ||
    role === "admin" ||
    (role === "member" && note.authorId === currentUserId);

  const canPin = role === "owner" || role === "admin";

  function startEdit() {
    setEditContent(note.content);
    setEditing(true);
    setTimeout(() => textareaRef.current?.focus(), 50);
  }

  function cancelEdit() {
    setEditing(false);
    setEditContent(note.content);
  }

  function saveEdit() {
    if (!editContent.trim()) return;
    onEdit(note.id, editContent.trim());
    setEditing(false);
  }

  return (
    <motion.div
      layout={!reducedMotion}
      initial={reducedMotion ? false : { opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reducedMotion ? undefined : { opacity: 0, height: 0 }}
      transition={{
        duration: reducedMotion ? 0 : 0.18,
        ease: [0.25, 1, 0.5, 1],
      }}
      className={cn(
        "border-border bg-card group rounded-(--radius-panel) border p-4 shadow-(--shadow-panel)",
        note.isPinned && "border-accent-blue/35 bg-accent-blue-soft/30",
      )}
    >
      {editing ? (
        <div className="space-y-3">
          <textarea
            ref={textareaRef}
            rows={3}
            className={cn(
              "text-foreground placeholder:text-muted-foreground w-full resize-none rounded-lg",
              "border-input bg-background border px-3 py-2.5 text-sm",
              "transition-control focus-visible:border-ring focus-visible:ring-ring/70 focus-visible:ring-offset-background focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none",
            )}
            value={editContent}
            onChange={(e) => setEditContent(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) saveEdit();
              if (e.key === "Escape") cancelEdit();
            }}
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={saveEdit}
              disabled={!editContent.trim() || isUpdating}
              className="bg-primary hover:bg-primary-hover text-primary-foreground transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium shadow-(--shadow-primary) focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 motion-safe:active:scale-[0.985] pointer-coarse:min-h-11"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" /> Save
            </button>
            <button
              type="button"
              onClick={cancelEdit}
              className="border-input bg-card text-muted-foreground hover:bg-muted hover:text-foreground transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none pointer-coarse:min-h-11"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" /> Cancel
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Header */}
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <AuthorAvatar
                name={note.authorName}
                avatarUrl={note.authorAvatarUrl}
              />
              <span className="text-foreground text-xs font-medium">
                {note.authorName}
              </span>
              <span className="text-muted-foreground text-xs tabular-nums">
                {formatRelative(note.createdAt)}
              </span>
              {note.isPinned && (
                <span className="text-accent-blue flex items-center gap-1 text-xs font-medium">
                  <Pin className="h-3 w-3" aria-hidden="true" />
                  Pinned
                </span>
              )}
            </div>
            {/* Actions — revealed on hover or focus */}
            <div className="flex items-center gap-1 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
              {canPin && (
                <button
                  type="button"
                  onClick={() => onTogglePin(note.id)}
                  aria-label={note.isPinned ? "Unpin note" : "Pin note"}
                  aria-pressed={note.isPinned}
                  disabled={isUpdating}
                  className="text-muted-foreground hover:bg-muted hover:text-accent-blue transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 pointer-coarse:size-11"
                >
                  {note.isPinned ? (
                    <PinOff className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              )}
              {canEdit && (
                <button
                  type="button"
                  onClick={startEdit}
                  aria-label="Edit note"
                  className="text-muted-foreground hover:bg-muted hover:text-foreground transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none pointer-coarse:size-11"
                >
                  <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
              {canEdit && (
                <button
                  type="button"
                  onClick={() => onDelete(note.id)}
                  aria-label="Delete note"
                  disabled={isUpdating}
                  className="text-muted-foreground hover:bg-danger-soft hover:text-danger transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 pointer-coarse:size-11"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {/* Content */}
          <p className="text-foreground text-sm leading-relaxed whitespace-pre-wrap">
            {note.content}
          </p>
        </>
      )}
    </motion.div>
  );
}

// ─── Main Section ─────────────────────────────────────────────────────────────

export function NotesFeedSection(props: NotesFeedSectionProps) {
  if (props.role === "client") return null;

  return <TeamNotesFeed {...props} />;
}

function TeamNotesFeed({ clientId, role }: NotesFeedSectionProps) {
  const utils = trpc.useUtils();
  const [composing, setComposing] = useState(false);
  const [draft, setDraft] = useState("");
  const composerRef = useRef<HTMLTextAreaElement>(null);

  const {
    data,
    isLoading,
    error,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = trpc.clientNotes.list.useInfiniteQuery(
    { clientId, limit: 20 },
    {
      getNextPageParam: (last) => last.nextCursor ?? undefined,
      staleTime: Infinity,
      gcTime: 10 * 60 * 1000,
    },
  );

  const allNotes: NoteItem[] = data?.pages.flatMap((p) => p.items) ?? [];
  const pinned = allNotes.filter((n) => n.isPinned);
  const unpinned = allNotes.filter((n) => !n.isPinned);

  // ─── Mutations ──────────────────────────────────────────────────────────────

  const createNote = trpc.clientNotes.create.useMutation({
    onSuccess: () => {
      utils.clientNotes.list.invalidate({ clientId });
      setDraft("");
      setComposing(false);
      toast.success("Note saved");
    },
    onError: (err) => toast.error(err.message),
  });

  const updateNote = trpc.clientNotes.update.useMutation({
    onSuccess: () => utils.clientNotes.list.invalidate({ clientId }),
    onError: (err) => toast.error(err.message),
  });

  const deleteNote = trpc.clientNotes.delete.useMutation({
    onMutate: async ({ noteId }) => {
      await utils.clientNotes.list.cancel({ clientId });
      const prev = utils.clientNotes.list.getInfiniteData({ clientId });
      // Optimistic removal
      utils.clientNotes.list.setInfiniteData({ clientId }, (old) => {
        if (!old) return old;
        return {
          ...old,
          pages: old.pages.map((page) => ({
            ...page,
            items: page.items.filter((n) => n.id !== noteId),
          })),
        };
      });
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) {
        utils.clientNotes.list.setInfiniteData({ clientId }, ctx.prev);
      }
      toast.error("Failed to delete note");
    },
    onSettled: () => utils.clientNotes.list.invalidate({ clientId }),
  });

  const togglePin = trpc.clientNotes.togglePin.useMutation({
    onSuccess: () => utils.clientNotes.list.invalidate({ clientId }),
    onError: (err) => toast.error(err.message),
  });

  // ─── Handlers ───────────────────────────────────────────────────────────────

  const handleCreate = useCallback(() => {
    if (!draft.trim()) return;
    createNote.mutate({ clientId, content: draft.trim() });
  }, [clientId, createNote, draft]);

  const handleEdit = useCallback(
    (noteId: string, content: string) => {
      updateNote.mutate({ noteId, content });
    },
    [updateNote],
  );

  const handleDelete = useCallback(
    (noteId: string) => {
      deleteNote.mutate({ noteId });
    },
    [deleteNote],
  );

  const handleTogglePin = useCallback(
    (noteId: string) => {
      togglePin.mutate({ noteId });
    },
    [togglePin],
  );

  const isPending =
    updateNote.isPending || deleteNote.isPending || togglePin.isPending;

  // ─── Render ─────────────────────────────────────────────────────────────────

  if (isLoading) {
    return (
      <div className="space-y-3">
        {[1, 2].map((i) => (
          <div
            key={i}
            className="bg-muted h-24 animate-pulse rounded-(--radius-panel)"
          />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <p className="text-destructive text-sm">
        Failed to load notes. Please refresh.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {/* Pinned section */}
      {pinned.length > 0 && (
        <div className="space-y-3">
          <h4 className="text-muted-foreground text-xs font-medium">Pinned</h4>
          <AnimatePresence>
            {pinned.map((note) => (
              <NoteCard
                key={note.id}
                note={note}
                role={role}
                onEdit={handleEdit}
                onDelete={handleDelete}
                onTogglePin={handleTogglePin}
                isUpdating={isPending}
              />
            ))}
          </AnimatePresence>
        </div>
      )}

      {/* Notes list */}
      {unpinned.length > 0 && (
        <div className="space-y-3">
          {pinned.length > 0 && (
            <h4 className="text-muted-foreground text-xs font-medium">Notes</h4>
          )}
          <AnimatePresence>
            {unpinned.map((note) => (
              <NoteCard
                key={note.id}
                note={note}
                role={role}
                onEdit={handleEdit}
                onDelete={handleDelete}
                onTogglePin={handleTogglePin}
                isUpdating={isPending}
              />
            ))}
          </AnimatePresence>
        </div>
      )}

      {/* Empty state */}
      {allNotes.length === 0 && !composing && (
        <div className="border-border bg-card flex flex-col items-center justify-center rounded-(--radius-panel) border py-12 shadow-(--shadow-panel)">
          <p className="text-muted-foreground text-sm font-medium">
            No notes yet
          </p>
          <p className="text-muted-foreground mt-1 text-xs">
            Internal notes are only visible to your team
          </p>
        </div>
      )}

      {/* Load more */}
      {hasNextPage && (
        <button
          type="button"
          onClick={() => fetchNextPage()}
          disabled={isFetchingNextPage}
          className="text-muted-foreground hover:text-foreground transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background w-full cursor-pointer rounded-lg py-2 text-xs font-medium focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 pointer-coarse:min-h-11"
        >
          {isFetchingNextPage ? "Loading…" : "Load more"}
        </button>
      )}

      {/* Composer */}
      {composing ? (
        <div className="bg-card border-accent-blue/35 space-y-3 rounded-(--radius-panel) border p-4 shadow-(--shadow-panel)">
          <div className="relative">
            <textarea
              ref={composerRef}
              autoFocus
              rows={4}
              aria-label="Write a note"
              aria-multiline="true"
              className={cn(
                "text-foreground placeholder:text-muted-foreground w-full resize-none rounded-lg",
                "border-input bg-background border px-3.5 py-2.5 text-sm",
                "transition-control focus-visible:border-ring focus-visible:ring-ring/70 focus-visible:ring-offset-background focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none",
              )}
              placeholder="Add an internal note..."
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey))
                  handleCreate();
                if (e.key === "Escape") {
                  setComposing(false);
                  setDraft("");
                }
              }}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-muted-foreground text-xs">
              <kbd className="font-mono">⌘+Enter</kbd> to save ·{" "}
              <kbd className="font-mono">Esc</kbd> to cancel
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setComposing(false);
                  setDraft("");
                }}
                className="border-input bg-card text-muted-foreground hover:bg-muted hover:text-foreground transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-medium focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none pointer-coarse:min-h-11"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCreate}
                disabled={!draft.trim() || createNote.isPending}
                className="bg-primary hover:bg-primary-hover text-primary-foreground transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background cursor-pointer rounded-lg px-4 py-1.5 text-xs font-medium shadow-(--shadow-primary) focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 motion-safe:active:scale-[0.985] pointer-coarse:min-h-11"
              >
                {createNote.isPending ? "Saving…" : "Save note"}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            setComposing(true);
            setTimeout(() => composerRef.current?.focus(), 50);
          }}
          className="border-accent-blue/35 text-link hover:border-accent-blue hover:bg-accent-blue-soft transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background flex w-full cursor-pointer items-center gap-2 rounded-(--radius-panel) border border-dashed px-4 py-3.5 text-sm font-medium focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none motion-safe:active:scale-[0.99] pointer-coarse:min-h-11"
        >
          <Plus className="h-4 w-4" aria-hidden="true" /> Add note
        </button>
      )}

      {/* Live region for async status */}
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {createNote.isPending ? "Saving note…" : ""}
      </div>
    </div>
  );
}
