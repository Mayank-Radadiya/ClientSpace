"use client";
// src/features/projects/components/tabs/MilestonesTab.tsx
// Flat list view of milestones with status filters.
// Click a row to open MilestoneCommandPanel.

import { useState, useMemo } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Plus, Loader2 } from "lucide-react";
import { format } from "date-fns";
import { useMilestoneClock } from "../../hooks/useMilestoneClock";
import { useMilestones } from "../hooks/useMilestones";
import { MilestoneCommandPanel } from "../MilestoneCommandPanel";
import type { Milestone, MilestoneStatus, MilestonePriority } from "../types";
import { cn } from "@/lib/utils";

const STATUS_STYLES: Record<
  MilestoneStatus,
  { bg: string; text: string; dot: string }
> = {
  todo: {
    bg: "bg-muted",
    text: "text-muted-foreground",
    dot: "bg-muted-foreground",
  },
  in_progress: {
    bg: "bg-accent-blue-soft",
    text: "text-accent-blue",
    dot: "bg-accent-blue",
  },
  done: {
    bg: "bg-success-soft",
    text: "text-success",
    dot: "bg-success",
  },
};

const PRIORITY_STYLES: Record<MilestonePriority, string> = {
  low: "text-muted-foreground",
  medium: "text-accent-blue",
  high: "text-warning",
  urgent: "text-danger",
};

const PRIORITY_ICON: Record<MilestonePriority, string> = {
  low: "▽",
  medium: "◇",
  high: "▲",
  urgent: "⬆",
};

interface MilestonesTabProps {
  projectId: string;
  members?: Array<{ userId: string; name: string; avatarUrl: string | null }>;
}

type FilterState = "all" | MilestoneStatus;

export function MilestonesTab({ projectId, members }: MilestonesTabProps) {
  const now = useMilestoneClock();
  const { milestones, isLoading, create } = useMilestones(projectId);
  const [activeFilter, setActiveFilter] = useState<FilterState>("all");
  const [activeMilestone, setActiveMilestone] = useState<Milestone | null>(
    null,
  );
  const [isCreating, setIsCreating] = useState(false);
  const [newTitle, setNewTitle] = useState("");

  const filtered = useMemo(
    () =>
      activeFilter === "all"
        ? milestones
        : milestones.filter((m) => m.status === activeFilter),
    [milestones, activeFilter],
  );

  const counts = useMemo(
    () => ({
      all: milestones.length,
      todo: milestones.filter((m) => m.status === "todo").length,
      in_progress: milestones.filter((m) => m.status === "in_progress").length,
      done: milestones.filter((m) => m.status === "done").length,
    }),
    [milestones],
  );

  const handleCreate = async () => {
    if (!newTitle.trim()) return;
    setIsCreating(true);
    try {
      await create({
        projectId,
        title: newTitle.trim(),
        status: "todo",
        priority: "medium",
        order: milestones.length,
      });
      setNewTitle("");
      setIsCreating(false);
    } catch {
      setIsCreating(false);
    }
  };

  const filters: { key: FilterState; label: string }[] = [
    { key: "all", label: `All (${counts.all})` },
    { key: "todo", label: `To Do (${counts.todo})` },
    { key: "in_progress", label: `In Progress (${counts.in_progress})` },
    { key: "done", label: `Done (${counts.done})` },
  ];

  if (isLoading) {
    return (
      <div className="text-muted-foreground flex items-center justify-center py-24">
        <Loader2 size={18} className="animate-spin" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 py-4">
      {/* Filter row */}
      <div className="scrollbar-none flex items-center gap-2 overflow-x-auto px-1">
        {filters.map((f) => (
          <button
            type="button"
            key={f.key}
            onClick={() => setActiveFilter(f.key)}
            className={cn(
              "transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background cursor-pointer rounded-full px-3 py-1 text-xs font-medium whitespace-nowrap focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none",
              activeFilter === f.key
                ? "bg-primary text-primary-foreground"
                : "bg-muted text-muted-foreground hover:bg-muted/80",
            )}
            aria-pressed={activeFilter === f.key}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Milestone list */}
      <ul className="divide-border flex flex-col divide-y" role="list">
        <AnimatePresence initial={false}>
          {filtered.length === 0 && (
            <motion.li
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="text-muted-foreground py-16 text-center text-sm"
            >
              {activeFilter === "all"
                ? "No milestones yet."
                : `No milestones with status "${activeFilter}".`}
            </motion.li>
          )}
          {filtered.map((m, i) => {
            const st = STATUS_STYLES[m.status];
            const isOverdue =
              now !== null &&
              !m.completed &&
              m.dueDate &&
              new Date(m.dueDate).getTime() < now;
            const completedSubs = m.subTasks.filter((s) => s.completed).length;

            return (
              <motion.li
                key={m.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ delay: i * 0.04, duration: 0.2 }}
                onClick={() => setActiveMilestone(m)}
                className="group hover:bg-muted/50 flex cursor-pointer items-center gap-3 px-1 py-3 transition-colors"
                role="button"
                aria-label={`Edit milestone: ${m.title}`}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") setActiveMilestone(m);
                }}
              >
                {/* Status dot */}
                <span
                  className={cn(
                    "mt-0.5 h-2 w-2 flex-shrink-0 rounded-full",
                    st.dot,
                  )}
                  aria-hidden
                />

                {/* Title + meta */}
                <div className="flex min-w-0 flex-1 flex-col">
                  <span
                    className={cn(
                      "text-foreground truncate text-sm font-medium",
                      m.status === "done" &&
                        "text-muted-foreground line-through",
                    )}
                  >
                    {m.title}
                  </span>
                  <div className="text-muted-foreground flex items-center gap-3 text-xs tabular-nums">
                    {m.dueDate && (
                      <span className={cn(isOverdue && "text-danger")}>
                        {format(new Date(m.dueDate), "MMM d")}
                      </span>
                    )}
                    {m.subTasks.length > 0 && (
                      <span>
                        {completedSubs}/{m.subTasks.length} sub-tasks
                      </span>
                    )}
                  </div>
                </div>

                {/* Priority icon */}
                <span
                  className={cn(
                    "flex-shrink-0 text-sm",
                    PRIORITY_STYLES[m.priority],
                  )}
                  aria-label={`Priority: ${m.priority}`}
                  title={m.priority}
                >
                  {PRIORITY_ICON[m.priority]}
                </span>

                {/* Status badge */}
                <span
                  className={cn(
                    "flex-shrink-0 rounded-full px-2 py-0.5 text-xs font-medium",
                    st.bg,
                    st.text,
                  )}
                >
                  {m.status.replace("_", " ")}
                </span>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>

      {/* Quick-add row */}
      <div className="flex items-center gap-2">
        <input
          type="text"
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") handleCreate();
          }}
          placeholder="Add milestone…"
          className="border-border bg-background text-foreground placeholder:text-muted-foreground focus:ring-ring flex-1 rounded-md border px-3 py-2 text-sm focus:ring-1 focus:outline-none"
          aria-label="New milestone title"
        />
        <button
          type="button"
          onClick={handleCreate}
          disabled={isCreating || !newTitle.trim()}
          className="bg-primary text-primary-foreground hover:bg-primary-hover transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background flex h-9 w-9 cursor-pointer items-center justify-center rounded-md focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:opacity-50"
          aria-label="Create milestone"
        >
          {isCreating ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <Plus size={14} />
          )}
        </button>
      </div>

      {/* Detail panel */}
      <MilestoneCommandPanel
        milestone={activeMilestone}
        projectId={projectId}
        onClose={() => setActiveMilestone(null)}
        members={members}
      />
    </div>
  );
}
