"use client";
// src/features/projects/components/tabs/TimelineView.tsx
// Horizontal Gantt-style timeline using pure SVG.
// No third-party chart library — no bundle weight.

import { useMemo } from "react";
import { useMilestoneClock } from "../../hooks/useMilestoneClock";
import { useMilestones } from "../hooks/useMilestones";
import type { MilestoneStatus } from "../types";
import { Loader2 } from "lucide-react";

const STATUS_COLOR: Record<MilestoneStatus, string> = {
  todo: "var(--muted-foreground)", // slate-400
  in_progress: "var(--primary)", // blue-500
  done: "var(--success)", // green-500
};

const BAR_HEIGHT = 28;
const LABEL_W = 160;
const ROW_GAP = 8;

interface TimelineViewProps {
  projectId: string;
  projectStartDate: string | null;
  projectDeadline: string;
}

export function TimelineView({
  projectId,
  projectStartDate,
  projectDeadline,
}: TimelineViewProps) {
  const now = useMilestoneClock();
  const { milestones, isLoading } = useMilestones(projectId);

  const { rows, svgWidth, svgHeight, today } = useMemo(() => {
    const end = new Date(projectDeadline).getTime();
    const start = projectStartDate
      ? new Date(projectStartDate).getTime()
      : milestones.reduce(
          (earliest, milestone) =>
            Math.min(
              earliest,
              milestone.dueDate
                ? new Date(milestone.dueDate).getTime()
                : (now ?? end),
            ),
          Infinity,
        );
    const span = end - start || 86_400_000;

    const availableW = 600; // SVG track width
    const toX = (ts: number) =>
      LABEL_W +
      Math.max(0, Math.min(availableW, ((ts - start) / span) * availableW));

    const rows = milestones.map((m) => {
      const dueTs = m.dueDate ? new Date(m.dueDate).getTime() : end;
      const startTs = m.startDate
        ? new Date(m.startDate).getTime()
        : dueTs - 86400000 * 3; // 3-day bar if no start

      return {
        id: m.id,
        title: m.title,
        status: m.status,
        x1: toX(startTs),
        x2: Math.max(toX(startTs) + 6, toX(dueTs)), // min 6px bar
        isOverdue: now !== null && !m.completed && dueTs < now,
      };
    });

    const svgWidth = LABEL_W + availableW + 20;
    const svgHeight = milestones.length * (BAR_HEIGHT + ROW_GAP) + ROW_GAP + 32; // + header
    const today = now === null ? null : toX(now);

    return { rows, svgWidth, svgHeight, today };
  }, [milestones, projectStartDate, projectDeadline, now]);

  if (isLoading) {
    return (
      <div className="text-muted-foreground flex items-center justify-center py-24">
        <Loader2 size={18} className="animate-spin" />
      </div>
    );
  }

  if (milestones.length === 0) {
    return (
      <div className="text-muted-foreground py-16 text-center text-sm">
        No milestones with dates to display.
      </div>
    );
  }

  return (
    <div className="border-border bg-card overflow-x-auto rounded-lg border p-4">
      <svg
        width={svgWidth}
        height={svgHeight}
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        aria-label="Project milestone timeline"
        role="img"
      >
        {/* Grid lines */}
        {rows.map((_, i) => (
          <line
            key={i}
            x1={LABEL_W}
            x2={svgWidth - 20}
            y1={32 + i * (BAR_HEIGHT + ROW_GAP) + BAR_HEIGHT / 2}
            y2={32 + i * (BAR_HEIGHT + ROW_GAP) + BAR_HEIGHT / 2}
            stroke="var(--border)"
            strokeWidth="1"
            strokeDasharray="4 4"
          />
        ))}

        {/* Today line */}
        {today !== null && (
          <>
            <line
              x1={today}
              x2={today}
              y1={24}
              y2={svgHeight - 4}
              stroke="var(--destructive)"
              strokeWidth="1.5"
              strokeDasharray="4 4"
              opacity={0.7}
            />
            <text
              x={today + 4}
              y={20}
              fill="var(--destructive)"
              fontSize="9"
              fontFamily="system-ui"
            >
              Today
            </text>
          </>
        )}

        {rows.map((row, i) => {
          const y = 32 + i * (BAR_HEIGHT + ROW_GAP);
          const color = row.isOverdue
            ? "var(--destructive)"
            : STATUS_COLOR[row.status];

          return (
            <g key={row.id} role="listitem" aria-label={row.title}>
              {/* Label */}
              <text
                x={0}
                y={y + BAR_HEIGHT / 2 + 4}
                fontSize="11"
                fontFamily="system-ui"
                fill="currentColor"
                className="fill-foreground"
              >
                {row.title.length > 18
                  ? row.title.slice(0, 16) + "…"
                  : row.title}
              </text>

              {/* Track background */}
              <rect
                x={LABEL_W}
                y={y + 4}
                width={600}
                height={BAR_HEIGHT - 8}
                rx="3"
                fill="var(--muted)"
              />

              {/* Bar */}
              <rect
                x={row.x1}
                y={y + 4}
                width={Math.max(6, row.x2 - row.x1)}
                height={BAR_HEIGHT - 8}
                rx="3"
                fill={color}
                opacity={row.status === "done" ? 0.75 : 1}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
