import { cn } from "@/lib/utils";
import { PRIORITY_CONFIG, type ProjectPriority } from "./ProjectCard.constants";

interface PriorityBadgeProps {
  priority: ProjectPriority;
  className?: string;
}

const PRIORITY_LABELS: Record<ProjectPriority, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  urgent: "Urgent",
};

export function PriorityBadge({ priority, className }: PriorityBadgeProps) {
  const config = PRIORITY_CONFIG[priority];

  return (
    <span
      className={cn(
        "text-muted-foreground inline-flex items-center gap-1.5 text-xs font-medium",
        className,
      )}
    >
      <span
        className={cn(
          "size-1.5 shrink-0 rounded-full",
          config.dot,
          priority === "urgent" && "animate-pulse",
        )}
      />
      {PRIORITY_LABELS[priority]}
    </span>
  );
}
