import { cn } from "@/lib/utils";
import type { ProjectStatus } from "./ProjectCard.constants";

const statuses: Record<ProjectStatus, { label: string; tone: string }> = {
  not_started: { label: "Not started", tone: "bg-muted text-muted-foreground" },
  in_progress: { label: "In progress", tone: "bg-muted text-(--link)" },
  review: { label: "In review", tone: "bg-(--warning-soft) text-warning" },
  completed: { label: "Completed", tone: "bg-(--success-soft) text-success" },
  on_hold: { label: "On hold", tone: "bg-muted text-(--info)" },
  archived: { label: "Archived", tone: "bg-muted text-muted-foreground" },
};

export function StatusBadge({
  status,
  isOverdue,
  className,
}: {
  status: ProjectStatus;
  isOverdue?: boolean;
  className?: string;
}) {
  const { label, tone } = isOverdue
    ? { label: "Overdue", tone: "bg-(--danger-soft) text-destructive" }
    : statuses[status];

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-1 text-xs leading-none font-medium whitespace-nowrap",
        tone,
        className,
      )}
    >
      <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-current" />
      {label}
    </span>
  );
}
