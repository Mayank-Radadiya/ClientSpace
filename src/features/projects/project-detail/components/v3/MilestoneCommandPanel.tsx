"use client";

// src/features/projects/project-detail/components/v3/MilestoneCommandPanel.tsx
// Full milestone detail panel — position: absolute inside relative wrapper.
// Replaces MilestoneSlideOver.tsx (position: fixed + backdrop).

import { useState, useEffect, useRef, useCallback, useId } from "react";
import { motion, AnimatePresence } from "motion/react";
import { useReducedMotion } from "../../hooks/useReducedMotion";
import { X, Trash2, Plus, Check, Calendar, User } from "lucide-react";
import type { Milestone, SubTask } from "../../types";
import type {
  MilestoneStatus,
  MilestonePriority,
  UpdateMilestoneInput,
} from "../../../schemas";

/* ── Status Segmented Control ─────────────────────────────── */
const STATUSES = [
  { value: "todo", label: "To do" },
  { value: "in_progress", label: "In progress" },
  { value: "done", label: "Done" },
] as const;

function statusSegmentColor(
  s: string,
  isActive: boolean,
): { bg: string; color: string } {
  if (!isActive) return { bg: "transparent", color: "var(--pd-text-muted)" };
  switch (s) {
    case "todo":
      return { bg: "var(--pd-status-hold-bg)", color: "var(--pd-status-hold)" };
    case "in_progress":
      return {
        bg: "var(--pd-status-progress-bg)",
        color: "var(--pd-status-progress)",
      };
    case "done":
      return { bg: "var(--pd-status-done-bg)", color: "var(--pd-status-done)" };
    default:
      return { bg: "transparent", color: "var(--pd-text-muted)" };
  }
}

/* ── Priority Selector ────────────────────────────────────── */
const PRIORITIES = [
  { value: "low", label: "Low", color: "var(--pd-priority-low)" },
  { value: "medium", label: "Medium", color: "var(--pd-priority-medium)" },
  { value: "high", label: "High", color: "var(--pd-priority-high)" },
  { value: "urgent", label: "Urgent", color: "var(--destructive)" },
] as const;

/* ── Main Component ───────────────────────────────────────── */
interface MilestoneCommandPanelProps {
  milestone: Milestone | null;
  onClose: () => void;
  onUpdate?: (input: UpdateMilestoneInput) => void;
  onDelete?: (id: string) => void;
  isSaving: boolean;
}

export function MilestoneCommandPanel({
  milestone,
  onClose,
  onUpdate,
  onDelete,
  isSaving,
}: MilestoneCommandPanelProps) {
  const statusGroup = useId();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<MilestoneStatus>("todo");
  const [priority, setPriority] = useState<MilestonePriority>("medium");
  const [subTasks, setSubTasks] = useState<SubTask[]>([]);
  const [newSubTask, setNewSubTask] = useState("");
  const [subTasksDirty, setSubTasksDirty] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);

  // Reset the draft before showing a different milestone.
  const [previousMilestone, setPreviousMilestone] = useState<Milestone | null>(
    null,
  );
  if (milestone !== previousMilestone) {
    setPreviousMilestone(milestone);
    if (milestone) {
      setTitle(milestone.title);
      setDescription(milestone.description || "");
      setStatus(milestone.status || (milestone.completed ? "done" : "todo"));
      setPriority(milestone.priority || "medium");
      setSubTasks(milestone.sub_tasks ?? []);
      setNewSubTask("");
      setSubTasksDirty(false);
    }
  }

  // Focus title on open
  useEffect(() => {
    if (milestone && titleRef.current) {
      titleRef.current.focus();
    }
  }, [milestone]);

  const handleSave = () => {
    if (!milestone || !title.trim()) return;
    onUpdate?.({
      id: milestone.id,
      title: title.trim(),
      description: description.trim() || null,
      status,
      priority,
      ...(subTasksDirty ? { subTasks } : {}),
    });
  };

  const handleDelete = () => {
    if (milestone) onDelete?.(milestone.id);
  };

  const addSubTask = useCallback(() => {
    if (!newSubTask.trim() || subTasks.length >= 50) return;
    setSubTasks((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        title: newSubTask.trim(),
        completed: false,
      },
    ]);
    setSubTasksDirty(true);
    setNewSubTask("");
  }, [newSubTask, subTasks.length]);

  const toggleSubTask = useCallback((id: string) => {
    setSubTasks((prev) =>
      prev.map((st) =>
        st.id === id ? { ...st, completed: !st.completed } : st,
      ),
    );
    setSubTasksDirty(true);
  }, []);

  const removeSubTask = useCallback((id: string) => {
    setSubTasks((prev) => prev.filter((st) => st.id !== id));
    setSubTasksDirty(true);
  }, []);

  const reducedMotion = useReducedMotion();

  return (
    <AnimatePresence>
      {milestone && (
        <motion.div
          key={milestone.id}
          className="pointer-events-none fixed inset-0 z-40 overflow-hidden xl:absolute"
        >
          <motion.div
            initial={reducedMotion ? false : { x: "100%" }}
            animate={{ x: 0 }}
            exit={reducedMotion ? undefined : { x: "100%" }}
            transition={{
              duration: reducedMotion ? 0 : 0.2,
              ease: [0.165, 0.84, 0.44, 1],
            }}
            className="pd-scroll pointer-events-auto absolute inset-y-0 right-0 flex h-full max-w-full flex-col"
            style={{
              width: "min(420px, 100%)",
              background: "var(--popover)",
              boxShadow: "var(--shadow-popover)",
              borderLeft: "1px solid var(--pd-border)",
            }}
            role="complementary"
            aria-label={`Milestone details: ${milestone.title}`}
            tabIndex={-1}
            autoFocus
            onKeyDown={(e) => {
              if (
                e.key === "Escape" &&
                (e.target as HTMLElement).tagName !== "INPUT" &&
                (e.target as HTMLElement).tagName !== "TEXTAREA"
              ) {
                e.stopPropagation();
                onClose();
              }
            }}
          >
            {/* Header */}
            <div
              className="flex items-center justify-between border-b px-5 py-4"
              style={{ borderColor: "var(--pd-divider)" }}
            >
              <span
                style={{
                  fontSize: 11,

                  letterSpacing: "0.06em",
                  color: "var(--pd-text-muted)",
                }}
              >
                Milestone Details
              </span>
              <button
                type="button"
                onClick={onClose}
                className="transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
                style={{ color: "var(--pd-text-muted)" }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = "var(--pd-accent-subtle)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = "transparent";
                }}
                aria-label="Close milestone panel"
              >
                <X size={16} />
              </button>
            </div>

            {/* Body */}
            <fieldset
              disabled={isSaving || !onUpdate}
              className="min-w-0 flex-1 overflow-y-auto p-5"
            >
              {/* Title */}
              <input
                aria-label="Milestone title"
                maxLength={300}
                ref={titleRef}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="mb-5 w-full border-none bg-transparent outline-none"
                style={{
                  fontFamily: "var(--font-display)",
                  fontSize: 20,
                  fontWeight: 700,
                  color: "var(--pd-text-primary)",
                  letterSpacing: "-0.01em",
                }}
                placeholder="Milestone title"
              />

              {/* Status — Segmented control */}
              <div className="mb-5">
                <div
                  className="mb-2"
                  style={{ fontSize: 11, color: "var(--pd-text-muted)" }}
                >
                  Status
                </div>
                <div
                  className="flex overflow-hidden rounded-lg"
                  style={{
                    border: "1px solid var(--pd-border)",
                    background: "var(--pd-elevated)",
                  }}
                  role="radiogroup"
                  aria-label="Milestone status"
                >
                  {STATUSES.map((s) => {
                    const isActive = status === s.value;
                    const colors = statusSegmentColor(s.value, isActive);
                    return (
                      <label
                        key={s.value}
                        className="has-focus-visible:outline-ring relative flex-1 cursor-pointer py-2 text-center duration-(--duration-fast) has-focus-visible:z-10 has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 motion-safe:transition-colors"
                        style={{
                          fontSize: 12,
                          fontWeight: isActive ? 600 : 400,
                          background: colors.bg,
                          color: colors.color,
                          borderRight:
                            s.value !== "done"
                              ? "1px solid var(--pd-divider)"
                              : "none",
                        }}
                      >
                        <input
                          className="sr-only"
                          type="radio"
                          name={statusGroup}
                          value={s.value}
                          checked={isActive}
                          onChange={() => setStatus(s.value)}
                        />
                        {s.label}
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Priority */}
              <div className="mb-5">
                <label
                  className="mb-2 block"
                  style={{
                    fontSize: 11,
                    color: "var(--pd-text-muted)",
                  }}
                >
                  Priority
                </label>
                <div
                  className="flex flex-wrap gap-2"
                  role="listbox"
                  aria-label="Milestone priority"
                >
                  {PRIORITIES.map((p) => {
                    const isActive = priority === p.value;
                    return (
                      <button
                        type="button"
                        key={p.value}
                        onClick={() => setPriority(p.value)}
                        className="focus-visible:ring-ring/70 focus-visible:ring-offset-background flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-2 duration-(--duration-fast) focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none motion-safe:transition-colors"
                        style={{
                          fontSize: 12,
                          background: isActive
                            ? `color-mix(in srgb, ${p.color} 8.24%, transparent)`
                            : "var(--pd-elevated)",
                          border: isActive
                            ? `1px solid color-mix(in srgb, ${p.color} 25.10%, transparent)`
                            : "1px solid var(--pd-border)",
                          color: isActive
                            ? "var(--foreground)"
                            : "var(--muted-foreground)",
                          fontWeight: isActive ? 500 : 400,
                        }}
                        role="option"
                        aria-selected={isActive}
                      >
                        <span
                          className={`inline-block h-2 w-2 rounded-full ${
                            p.value === "urgent" && isActive
                              ? "pd-pulse-critical"
                              : ""
                          }`}
                          style={{ background: p.color }}
                        />
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Description */}
              <div className="mb-5">
                <label
                  className="mb-1.5 block"
                  style={{
                    fontSize: 11,
                    color: "var(--pd-text-muted)",
                  }}
                >
                  Description
                </label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  maxLength={10000}
                  rows={3}
                  className="w-full resize-none rounded-lg p-3 transition-colors outline-none focus:ring-1"
                  style={{
                    background: "var(--pd-elevated)",
                    border: "1px solid var(--pd-border)",

                    fontSize: 13,
                    color: "var(--pd-text-primary)",
                    lineHeight: 1.5,
                  }}
                  placeholder="Add description..."
                />
              </div>

              {/* Due date */}
              <div className="mb-5">
                <label
                  className="mb-1.5 flex items-center gap-1.5"
                  style={{
                    fontSize: 11,
                    color: "var(--pd-text-muted)",
                  }}
                >
                  <Calendar size={12} />
                  Due Date
                </label>
                <div
                  className="rounded-lg px-3 py-2"
                  style={{
                    background: "var(--pd-elevated)",
                    border: "1px solid var(--pd-border)",

                    fontSize: 13,
                    color: "var(--pd-text-primary)",
                  }}
                >
                  {milestone.due_date
                    ? new Date(milestone.due_date).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })
                    : "No due date"}
                </div>
              </div>

              {/* Assignee */}
              {milestone.assignee && (
                <div className="mb-5">
                  <label
                    className="mb-1.5 flex items-center gap-1.5"
                    style={{
                      fontSize: 11,
                      color: "var(--pd-text-muted)",
                    }}
                  >
                    <User size={12} />
                    Assignee
                  </label>
                  <div
                    className="flex items-center gap-2 rounded-lg px-3 py-2"
                    style={{
                      background: "var(--pd-elevated)",
                      border: "1px solid var(--pd-border)",
                    }}
                  >
                    <div
                      className="flex h-6 w-6 items-center justify-center rounded-full"
                      style={{
                        background: "var(--primary)",
                        color: "var(--primary-foreground)",

                        fontSize: 10,
                        fontWeight: 600,
                      }}
                    >
                      {milestone.assignee.name
                        .split(" ")
                        .map((w) => w[0])
                        .join("")
                        .toUpperCase()
                        .slice(0, 2)}
                    </div>
                    <span
                      style={{
                        fontSize: 13,
                        color: "var(--pd-text-primary)",
                      }}
                    >
                      {milestone.assignee.name}
                    </span>
                  </div>
                </div>
              )}

              {/* Divider */}
              <div
                className="my-4"
                style={{ height: 1, background: "var(--pd-divider)" }}
              />

              {/* Sub-tasks */}
              <div>
                <label
                  className="mb-2 block"
                  style={{
                    fontSize: 11,
                    color: "var(--pd-text-muted)",
                  }}
                >
                  Sub-tasks ({subTasks.filter((s) => s.completed).length}/
                  {subTasks.length})
                </label>
                <div className="flex flex-col gap-1.5">
                  {subTasks.map((st) => (
                    <div
                      key={st.id}
                      className="group flex items-center gap-2.5 rounded-lg px-3 py-2 transition-colors"
                      style={{ background: "var(--pd-elevated)" }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background =
                          "var(--pd-accent-subtle)";
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = "var(--pd-elevated)";
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => toggleSubTask(st.id)}
                        className="transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
                        style={{
                          border: st.completed
                            ? "none"
                            : "1.5px solid var(--pd-border)",
                          background: st.completed
                            ? "var(--primary)"
                            : "transparent",
                        }}
                        aria-label={
                          st.completed
                            ? `Mark "${st.title}" as incomplete`
                            : `Mark "${st.title}" as complete`
                        }
                      >
                        {st.completed && (
                          <Check
                            size={10}
                            color="var(--primary-foreground)"
                            strokeWidth={3}
                          />
                        )}
                      </button>
                      <span
                        className="flex-1"
                        style={{
                          fontSize: 13,
                          color: st.completed
                            ? "var(--pd-text-muted)"
                            : "var(--pd-text-primary)",
                          textDecoration: st.completed
                            ? "line-through"
                            : "none",
                        }}
                      >
                        {st.title}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeSubTask(st.id)}
                        className="focus-visible:ring-ring/70 focus-visible:ring-offset-background h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded opacity-0 transition-opacity group-hover:opacity-60 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
                        style={{
                          color: "var(--pd-text-muted)",
                          display: "flex",
                        }}
                        aria-label={`Remove "${st.title}"`}
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))}
                </div>
                {/* Add subtask */}
                <div className="mt-2 flex items-center gap-2">
                  <input
                    value={newSubTask}
                    onChange={(e) => setNewSubTask(e.target.value)}
                    maxLength={500}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") addSubTask();
                    }}
                    placeholder="+ Add subtask"
                    className="flex-1 border-none bg-transparent py-1.5 outline-none"
                    style={{
                      fontSize: 13,
                      color: "var(--pd-text-primary)",
                    }}
                  />
                  {newSubTask.trim() && (
                    <button
                      type="button"
                      onClick={addSubTask}
                      className="transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background flex h-6 w-6 cursor-pointer items-center justify-center rounded focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
                      style={{
                        background: "var(--primary)",
                        color: "var(--primary-foreground)",
                      }}
                      aria-label="Add subtask"
                    >
                      <Plus size={12} />
                    </button>
                  )}
                </div>
              </div>
            </fieldset>

            {onUpdate && (
              <div
                className="flex items-center justify-between border-t px-5 py-3"
                style={{ borderColor: "var(--pd-divider)" }}
              >
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={isSaving || !onDelete}
                  className="transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50"
                  style={{
                    fontSize: 13,
                    color: "var(--pd-status-overdue)",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.opacity = "0.7";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.opacity = "1";
                  }}
                >
                  <Trash2 size={14} />
                  Delete
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={isSaving || !title.trim()}
                  className="bg-primary text-primary-foreground hover:bg-primary-hover transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background cursor-pointer rounded-lg px-4 py-2 text-[13px] font-medium focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 pointer-coarse:min-h-11"
                >
                  Save changes
                </button>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
