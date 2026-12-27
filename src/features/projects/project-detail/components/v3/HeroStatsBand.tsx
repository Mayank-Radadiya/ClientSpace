"use client";

import { useMemo } from "react";
import { differenceInDays, format } from "date-fns";
import { AlertTriangle, DollarSign, Clock, Activity } from "lucide-react";
import type { Project, Milestone } from "../../types";
import { formatCurrency } from "../../../utils/formatters";
import { cn } from "@/lib/utils";

/* ── Progress Ring ────────────────────────────────────────── */
function ProgressRing({ value, accent }: { value: number; accent: string }) {
  const radius = 22;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset =
    circumference - (Math.max(0, Math.min(100, value)) / 100) * circumference;

  return (
    <div
      className="relative flex items-center justify-center"
      style={{ width: 56, height: 56 }}
    >
      <svg className="h-full w-full -rotate-90 transform" viewBox="0 0 56 56">
        <circle
          className="text-border"
          strokeWidth="4"
          stroke="currentColor"
          fill="transparent"
          r={radius}
          cx="28"
          cy="28"
        />
        <circle
          strokeWidth="4"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          stroke={accent}
          fill="transparent"
          r={radius}
          cx="28"
          cy="28"
        />
      </svg>
      <div className="text-foreground absolute flex items-center justify-center text-[13px] font-bold">
        {Math.round(value)}
      </div>
    </div>
  );
}

/* ── Main Component ───────────────────────────────────────── */
interface HeroStatsBandProps {
  project: Project;
  milestones: Milestone[];
  invoicesTotal: number;
  health?: number;
}

export function HeroStatsBand({
  project,
  milestones,
  invoicesTotal,
  health,
}: HeroStatsBandProps) {
  /* Completion */
  const { completed, total, percentage } = useMemo(() => {
    const t = milestones.length;
    const c = milestones.filter((m) => m.completed).length;
    const pct = t > 0 ? Math.round((c / t) * 100) : 0;
    return { completed: c, total: t, percentage: pct };
  }, [milestones]);

  /* Timeline */
  const daysRemaining = useMemo(() => {
    if (!project.deadline) return null;
    return differenceInDays(new Date(project.deadline), new Date());
  }, [project.deadline]);

  const deadlineLabel = useMemo(() => {
    if (!project.deadline) return "—";
    return format(new Date(project.deadline), "MMM d, yyyy");
  }, [project.deadline]);

  const timelineUrgency = useMemo(() => {
    if (daysRemaining === null) return "neutral";
    if (daysRemaining < 0) return "overdue";
    if (daysRemaining < 7) return "warning";
    return "neutral";
  }, [daysRemaining]);

  const urgencyColor = {
    overdue: "var(--destructive)",
    warning: "var(--warning)",
    neutral: "var(--foreground)",
  }[timelineUrgency];

  /* Budget */
  const budgetCents = project.budget ?? null;
  const isOverBudget = budgetCents !== null && invoicesTotal > budgetCents;

  const healthScore = health !== undefined ? Number(health) : percentage;

  const stats = [
    {
      icon: Activity,
      label: "Health & progress",
      value: healthScore,
      isProgress: true,
      accent:
        healthScore >= 80
          ? "var(--success)"
          : healthScore >= 50
            ? "var(--warning)"
            : "var(--destructive)",
      sub: `${completed} of ${total} milestones`,
      isOverdue: false,
    },
    {
      icon: Clock,
      label: "Timeline",
      value: deadlineLabel,
      isProgress: false,
      accent: urgencyColor,
      sub:
        daysRemaining === null
          ? "No deadline set"
          : daysRemaining < 0
            ? `${Math.abs(daysRemaining)} days overdue`
            : daysRemaining === 0
              ? "Due today"
              : `${daysRemaining} days remaining`,
      isOverdue: daysRemaining !== null && daysRemaining < 0,
    },
    {
      icon: DollarSign,
      label: "Financials",
      value: formatCurrency(invoicesTotal),
      isProgress: false,
      accent: isOverBudget ? "var(--destructive)" : "var(--accent-blue)",
      sub: budgetCents
        ? isOverBudget
          ? `Over by ${formatCurrency(invoicesTotal - budgetCents)}`
          : `Budget: ${formatCurrency(budgetCents)}`
        : "No budget set",
      isOverdue: isOverBudget,
      progressFraction:
        budgetCents && budgetCents > 0 ? invoicesTotal / budgetCents : 0,
    },
  ];

  return (
    <div className="w-full px-4 py-4 sm:px-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <div
              key={stat.label}
              className={cn(
                "bg-card flex min-w-0 flex-col justify-between rounded-(--radius-panel) border p-3 shadow-(--shadow-panel) sm:p-4",
                stat.label === "Financials" && "col-span-2 md:col-span-1",
              )}
            >
              {/* Top row: Label + Icon */}
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-muted-foreground text-xs font-medium">
                  {stat.label}
                </span>
                <div className="bg-muted flex size-7 shrink-0 items-center justify-center rounded-md">
                  <Icon className="h-4 w-4" style={{ color: stat.accent }} />
                </div>
              </div>

              {/* Middle row: Value or Progress Ring */}
              <div className="mb-2 flex items-center gap-3">
                {stat.isProgress ? (
                  <ProgressRing
                    value={stat.value as number}
                    accent={stat.accent}
                  />
                ) : (
                  <div className="text-foreground text-xl font-semibold tracking-tight tabular-nums">
                    {stat.value}
                  </div>
                )}
              </div>

              {/* Financial Progress Bar */}
              {!stat.isProgress &&
                stat.label === "Financials" &&
                stat.progressFraction !== undefined && (
                  <div className="bg-muted mb-2 h-[3px] w-full overflow-hidden rounded-full">
                    <div
                      className="h-full origin-left rounded-full duration-(--duration-slow) ease-(--ease-out-quart) motion-safe:transition-transform"
                      style={{
                        transform: `scaleX(${Math.min(1, Math.max(0, stat.progressFraction))})`,
                        background: stat.accent,
                      }}
                    />
                  </div>
                )}

              {/* Sub text */}
              <p
                className={cn(
                  "flex items-center gap-1.5 text-[12px] font-medium",
                  stat.isOverdue ? "text-destructive" : "text-muted-foreground",
                )}
              >
                {stat.isOverdue && <AlertTriangle className="h-3 w-3" />}
                {stat.sub}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
