"use client";

import { useState, useCallback, useMemo, useRef } from "react";
import { Plus, LayoutGrid, List } from "lucide-react";
import type { Milestone } from "../../types";
import type { MilestoneStatus } from "../../../schemas";

type ColumnId = MilestoneStatus;
const COLUMNS: { id: ColumnId; label: string }[] = [
  { id: "todo", label: "TO DO" },
  { id: "in_progress", label: "IN PROGRESS" },
  { id: "done", label: "DONE" },
];

function getMilestoneStatus(m: Milestone): ColumnId {
  if (m.completed || m.status === "done") return "done";
  if (m.status === "in_progress") return "in_progress";
  return "todo";
}

function priorityDotColor(p?: string): string {
  switch (p) {
    case "low":
      return "var(--pd-priority-low)";
    case "medium":
      return "var(--pd-priority-medium)";
    case "high":
      return "var(--pd-priority-high)";
    default:
      return "var(--pd-text-muted)";
  }
}

function InitialsAvatar({ name }: { name: string }) {
  const initials = name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
  const colors = [
    "var(--primary)",
    "var(--success)",
    "var(--warning)",
    "var(--destructive)",
    "var(--primary)",
  ];
  return (
    <div
      className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full"
      style={{
        background: colors[name.length % colors.length],
        color: "var(--primary-foreground)",
        fontFamily: "var(--font-data)",
        fontSize: 9,
        fontWeight: 600,
      }}
      title={name}
    >
      {initials}
    </div>
  );
}

function InlineAddForm({
  onSubmit,
  onCancel,
}: {
  onSubmit: (t: string) => void;
  onCancel: () => void;
}) {
  const [v, setV] = useState("");
  return (
    <div
      className="rounded-[10px] p-3"
      style={{
        background: "var(--pd-surface)",
        border: "1px solid var(--pd-accent)",
        boxShadow: "0 0 0 3px var(--pd-accent-subtle)",
      }}
    >
      <input
        autoFocus
        aria-label="Milestone name"
        maxLength={300}
        value={v}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && v.trim()) {
            onSubmit(v.trim());
            setV("");
          }
          if (e.key === "Escape") onCancel();
        }}
        placeholder="Milestone name..."
        className="w-full border-none bg-transparent outline-none"
        style={{
          fontFamily: "var(--font-display)",
          fontSize: 14,
          fontWeight: 500,
          color: "var(--pd-text-primary)",
        }}
      />
      <div className="mt-2 flex items-center justify-end gap-2">
        <button
          onClick={onCancel}
          className="rounded-[8px] px-2.5 py-1 text-xs"
          style={{
            fontFamily: "var(--font-data)",
            color: "var(--pd-text-secondary)",
          }}
        >
          Cancel
        </button>
        <button
          onClick={() => {
            if (v.trim()) {
              onSubmit(v.trim());
              setV("");
            }
          }}
          className="rounded-[8px] px-2.5 py-1 text-xs"
          style={{
            fontFamily: "var(--font-data)",
            background: "var(--pd-accent)",
            color: "var(--primary-foreground)",
          }}
        >
          Add
        </button>
      </div>
    </div>
  );
}

function EmptyColumnCard({
  onClick,
  colId,
}: {
  onClick: () => void;
  colId: ColumnId;
}) {
  const emptyIcons = {
    todo: "🎯",
    in_progress: "🚀",
    done: "🎉",
  };

  return (
    <button
      onClick={onClick}
      className="group flex w-full flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-black/10 py-10 transition-all hover:border-black/20 hover:bg-black/[0.02] dark:border-white/10 dark:hover:border-white/20 dark:hover:bg-white/[0.02]"
      style={{ minHeight: 160 }}
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-black/5 text-xl transition-transform duration-300 group-hover:scale-110 dark:bg-white/5">
        {emptyIcons[colId] || "✨"}
      </div>
      <div className="flex flex-col items-center gap-1">
        <span className="text-muted-foreground text-[13px] font-medium dark:text-gray-300">
          No milestones
        </span>
        <span className="text-muted-foreground flex items-center gap-1 text-[11px] font-medium transition-colors group-hover:text-indigo-600 dark:group-hover:text-indigo-400">
          <Plus size={12} /> Add milestone
        </span>
      </div>
    </button>
  );
}

function MilestoneCard({
  milestone,
  onClick,
  onDragStart,
}: {
  milestone: Milestone;
  onClick: () => void;
  onDragStart?: (e: React.DragEvent, ms: Milestone) => void;
}) {
  const [hov, setHov] = useState(false);
  const isOverdue = useMemo(
    () =>
      !milestone.due_date || milestone.completed
        ? false
        : new Date(milestone.due_date) < new Date(),
    [milestone],
  );
  const dueStr = useMemo(
    () =>
      milestone.due_date
        ? new Date(milestone.due_date).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
          })
        : null,
    [milestone.due_date],
  );

  return (
    <div
      role="button"
      tabIndex={0}
      draggable={!!onDragStart}
      onDragStart={
        onDragStart ? (event) => onDragStart(event, milestone) : undefined
      }
      onClick={onClick}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onClick();
        }
      }}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      className="group focus-visible:outline-ring cursor-pointer transition-all focus-visible:outline-2"
      style={{
        background: "var(--pd-surface)",
        border: `1px solid ${hov ? "color-mix(in srgb, var(--primary) 40%, transparent)" : "var(--pd-border)"}`,
        borderRadius: 12,
        boxShadow: hov ? "var(--pd-shadow-elevated)" : "var(--pd-shadow-card)",
        padding: "14px 16px",
        transform: hov ? "translateY(-1px)" : "translateY(0)",
      }}
    >
      <div className="flex items-start gap-2">
        <span
          className="mt-0.5 shrink-0 cursor-grab opacity-0 transition-opacity group-hover:opacity-40"
          style={{ color: "var(--pd-text-muted)", fontSize: 12, lineHeight: 1 }}
        >
          ⠿
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <h4
              className="truncate"
              style={{
                fontFamily: "var(--font-data)",
                fontSize: 13,
                fontWeight: 500,
                color: "var(--pd-text-primary)",
              }}
            >
              {milestone.title}
            </h4>
            {milestone.priority && (
              <span
                className="inline-block h-2 w-2 shrink-0 rounded-full"
                style={{ background: priorityDotColor(milestone.priority) }}
              />
            )}
          </div>
          {milestone.description && (
            <p
              className="mt-1 line-clamp-2"
              style={{
                fontFamily: "var(--font-data)",
                fontSize: 11,
                color: "var(--pd-text-muted)",
                lineHeight: 1.4,
              }}
            >
              {milestone.description}
            </p>
          )}
        </div>
      </div>
      <div className="mt-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          {dueStr && (
            <span
              className="inline-flex items-center rounded-md px-1.5 py-0.5"
              style={{
                fontFamily: "var(--font-data)",
                fontSize: 11,
                color: isOverdue
                  ? "var(--pd-status-overdue)"
                  : "var(--pd-text-muted)",
                background: isOverdue
                  ? "var(--pd-status-overdue-bg)"
                  : "var(--pd-elevated)",
              }}
            >
              {dueStr}
            </span>
          )}
        </div>
        {milestone.assignee && (
          <InitialsAvatar name={milestone.assignee.name} />
        )}
      </div>
    </div>
  );
}

interface MilestonesKanbanProps {
  milestones: Milestone[];
  onMilestoneClick: (milestone: Milestone) => void;
  onAddMilestone?: (status: ColumnId, title: string) => void;
  onMoveMilestone?: (id: string, newStatus: ColumnId) => void;
}

export function MilestonesKanban({
  milestones,
  onMilestoneClick,
  onAddMilestone,
  onMoveMilestone,
}: MilestonesKanbanProps) {
  const [view, setView] = useState<"board" | "list">("board");
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState("order");
  const [addingTo, setAddingTo] = useState<ColumnId | null>(null);
  const [dragOverCol, setDragOverCol] = useState<ColumnId | null>(null);
  const draggedRef = useRef<Milestone | null>(null);

  const grouped = useMemo(() => {
    const r: Record<ColumnId, Milestone[]> = {
      todo: [],
      in_progress: [],
      done: [],
    };
    milestones.forEach((m) => r[getMilestoneStatus(m)].push(m));
    Object.values(r).forEach((items) =>
      items.sort((a, b) => {
        if (sort === "title") return a.title.localeCompare(b.title);
        if (sort === "due")
          return (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999");
        return a.order - b.order;
      }),
    );
    return r;
  }, [milestones, sort]);

  const handleDragStart = useCallback((e: React.DragEvent, ms: Milestone) => {
    draggedRef.current = ms;
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", ms.id);
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent, colId: ColumnId) => {
      e.preventDefault();
      setDragOverCol(null);
      if (
        draggedRef.current &&
        getMilestoneStatus(draggedRef.current) !== colId
      )
        onMoveMilestone?.(draggedRef.current.id, colId);
      draggedRef.current = null;
    },
    [onMoveMilestone],
  );

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Milestones</h2>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex overflow-hidden rounded-md border">
            <button
              type="button"
              aria-label="Board view"
              aria-pressed={view === "board"}
              onClick={() => setView("board")}
              className="aria-pressed:bg-muted p-2"
            >
              <LayoutGrid size={14} />
            </button>
            <button
              type="button"
              aria-label="List view"
              aria-pressed={view === "list"}
              onClick={() => setView("list")}
              className="aria-pressed:bg-muted p-2"
            >
              <List size={14} />
            </button>
          </div>
          <select
            aria-label="Filter milestones by status"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            className="bg-background rounded-md border px-2 py-1.5 text-sm"
          >
            <option value="all">All statuses</option>
            {COLUMNS.map(({ id, label }) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
          <select
            aria-label="Sort milestones"
            value={sort}
            onChange={(event) => setSort(event.target.value)}
            className="bg-background rounded-md border px-2 py-1.5 text-sm"
          >
            <option value="order">Board order</option>
            <option value="due">Due date</option>
            <option value="title">Title</option>
          </select>
        </div>
      </div>

      <div
        className={
          view === "board" && filter === "all"
            ? "grid gap-4 lg:grid-cols-3"
            : "grid gap-4"
        }
      >
        {COLUMNS.filter(({ id }) => filter === "all" || filter === id).map(
          (col) => {
            const items = grouped[col.id];
            const isDragOver = dragOverCol === col.id;
            return (
              <div
                key={col.id}
                className="flex flex-col"
                onDragOver={
                  onMoveMilestone && view === "board"
                    ? (e) => {
                        if (draggedRef.current) {
                          e.preventDefault();
                          setDragOverCol(col.id);
                        }
                      }
                    : undefined
                }
                onDrop={
                  onMoveMilestone && view === "board"
                    ? (e) => handleDrop(e, col.id)
                    : undefined
                }
                onDragEnd={() => {
                  draggedRef.current = null;
                  setDragOverCol(null);
                }}
                onDragLeave={() => setDragOverCol(null)}
              >
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span
                      style={{
                        fontFamily: "var(--font-data)",
                        fontSize: 11,
                        textTransform: "uppercase",
                        letterSpacing: "0.08em",
                        color: "var(--pd-text-muted)",
                      }}
                    >
                      {col.label}
                    </span>
                    <span
                      className="flex h-[14px] min-w-[14px] items-center justify-center rounded-full px-0.5"
                      style={{
                        background: "var(--pd-elevated)",
                        color: "var(--pd-text-muted)",
                        fontFamily: "var(--font-data)",
                        fontSize: 10,
                        fontWeight: 600,
                      }}
                    >
                      {items.length}
                    </span>
                  </div>
                  {onAddMilestone && (
                    <button
                      type="button"
                      onClick={() => setAddingTo(col.id)}
                      className="text-muted-foreground hover:bg-muted rounded-md p-1"
                      aria-label={`Add milestone to ${col.label}`}
                    >
                      <Plus size={14} />
                    </button>
                  )}
                </div>
                <div
                  className="flex flex-col gap-3 rounded-2xl p-3 transition-colors"
                  style={{
                    minHeight:
                      view === "board" && filter === "all" ? 160 : undefined,
                    background: isDragOver
                      ? "var(--pd-accent-subtle)"
                      : "rgba(0,0,0,0.02)",
                    border: isDragOver
                      ? "1px dashed var(--pd-accent)"
                      : "1px solid transparent",
                  }}
                >
                  {items.length === 0 &&
                    addingTo !== col.id &&
                    (onAddMilestone ? (
                      <EmptyColumnCard
                        colId={col.id}
                        onClick={() => setAddingTo(col.id)}
                      />
                    ) : (
                      <p className="text-muted-foreground text-sm">
                        No milestones
                      </p>
                    ))}
                  {items.map((ms) => (
                    <MilestoneCard
                      key={ms.id}
                      milestone={ms}
                      onClick={() => onMilestoneClick(ms)}
                      onDragStart={
                        onMoveMilestone && view === "board"
                          ? handleDragStart
                          : undefined
                      }
                    />
                  ))}
                  {onAddMilestone && addingTo === col.id && (
                    <InlineAddForm
                      onSubmit={(title) => {
                        onAddMilestone(col.id, title);
                        setAddingTo(null);
                      }}
                      onCancel={() => setAddingTo(null)}
                    />
                  )}
                </div>
              </div>
            );
          },
        )}
      </div>
    </div>
  );
}
