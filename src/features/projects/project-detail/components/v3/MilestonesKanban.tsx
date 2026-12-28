"use client";

import { useState, useCallback, useMemo, useRef } from "react";
import {
  CheckCircle2,
  Circle,
  Clock,
  LayoutGrid,
  List,
  Plus,
} from "lucide-react";
import type { Milestone } from "../../types";
import type { MilestoneStatus } from "../../../schemas";

type ColumnId = MilestoneStatus;
const COLUMNS: { id: ColumnId; label: string }[] = [
  { id: "todo", label: "To do" },
  { id: "in_progress", label: "In progress" },
  { id: "done", label: "Done" },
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
      className="rounded-xl p-3"
      style={{
        background: "var(--pd-surface)",
        border: "1px solid var(--accent-blue)",
        boxShadow: "0 0 0 3px var(--accent-blue-soft)",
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
          type="button"
          onClick={onCancel}
          className="hover:bg-muted transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background cursor-pointer rounded-lg px-2.5 py-1 text-xs focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
          style={{
            color: "var(--pd-text-secondary)",
          }}
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => {
            if (v.trim()) {
              onSubmit(v.trim());
              setV("");
            }
          }}
          className="bg-primary text-primary-foreground hover:bg-primary-hover transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background cursor-pointer rounded-lg px-2.5 py-1 text-xs font-medium focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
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
  const EmptyIcon =
    colId === "done" ? CheckCircle2 : colId === "in_progress" ? Clock : Circle;

  return (
    <button
      type="button"
      onClick={onClick}
      className="group hover:bg-card focus-visible:ring-ring/70 focus-visible:ring-offset-background flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-(--control) p-4 duration-(--duration-fast) hover:border-(--accent-blue) focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none motion-safe:transition-[background-color,border-color]"
      style={{ minHeight: 160 }}
    >
      <div className="bg-card text-muted-foreground flex size-9 items-center justify-center rounded-md border">
        <EmptyIcon className="size-4" aria-hidden="true" />
      </div>
      <div className="flex flex-col items-center gap-1">
        <span className="text-muted-foreground text-[13px] font-medium">
          No milestones
        </span>
        <span className="text-muted-foreground flex items-center gap-1 text-xs font-medium transition-colors group-hover:text-(--link)">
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
      aria-label={`Open milestone details for ${milestone.title}`}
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
      data-interactive="true"
      className="group bg-card focus-visible:ring-ring/70 focus-visible:ring-offset-background cursor-pointer rounded-(--radius-panel) border px-3 py-3 shadow-(--shadow-panel) duration-(--duration-fast) ease-(--ease-out-quart) hover:border-(--accent-blue) hover:shadow-(--shadow-lift) focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none motion-safe:transition-[transform,border-color,box-shadow] motion-safe:hover:-translate-y-0.5"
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
              className="inline-flex items-center rounded-md px-1.5 py-0.5 tabular-nums"
              style={{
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
              className="hover:bg-muted transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background cursor-pointer p-2 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none aria-pressed:bg-(--accent-blue-soft) aria-pressed:text-(--link) pointer-coarse:size-11"
            >
              <LayoutGrid size={14} />
            </button>
            <button
              type="button"
              aria-label="List view"
              aria-pressed={view === "list"}
              onClick={() => setView("list")}
              className="hover:bg-muted transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background cursor-pointer p-2 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none aria-pressed:bg-(--accent-blue-soft) aria-pressed:text-(--link) pointer-coarse:size-11"
            >
              <List size={14} />
            </button>
          </div>
          <select
            aria-label="Filter milestones by status"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            className="bg-background rounded-md border border-(--control) px-2 py-1.5 text-sm pointer-coarse:min-h-11"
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
            className="bg-background rounded-md border border-(--control) px-2 py-1.5 text-sm pointer-coarse:min-h-11"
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
            ? "grid min-w-0 gap-3 lg:grid-cols-[repeat(3,minmax(0,1fr))]"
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
                className="flex min-w-0 flex-col"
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
                <div className="mb-1 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span
                      style={{
                        fontSize: 11,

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
                      className="text-muted-foreground hover:bg-muted hover:text-foreground transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background flex size-8 cursor-pointer items-center justify-center rounded-md focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none pointer-coarse:size-11"
                      aria-label={`Add milestone to ${col.label}`}
                    >
                      <Plus size={14} />
                    </button>
                  )}
                </div>
                <div
                  className="flex flex-col gap-3 rounded-(--radius-panel) p-2 duration-(--duration-fast) motion-safe:transition-[background-color,border-color]"
                  style={{
                    minHeight:
                      view === "board" && filter === "all" && items.length === 0
                        ? 112
                        : undefined,
                    background: isDragOver
                      ? "var(--accent-blue-soft)"
                      : "var(--muted)",
                    border: isDragOver
                      ? "1px dashed var(--accent-blue)"
                      : "1px solid var(--border)",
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
