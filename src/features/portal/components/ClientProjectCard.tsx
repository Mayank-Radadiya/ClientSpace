import Link from "next/link";
import { formatPortalDate, isPastPortalDate } from "../lib/calendar";
import { isActiveProject } from "../lib/project-status";
import { ArrowRight, ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";

type Milestone = { id: string; completed: boolean };

interface ClientProjectCardProps {
  today: string;
  project: {
    id: string;
    name: string;
    status: string;
    deadline: string | Date;
    milestones: Milestone[];
  };
}

function getStatusBadgeVariant(status: string) {
  switch (status) {
    case "completed":
      return "success" as const;
    case "review":
      return "warning" as const;
    case "on_hold":
      return "info" as const;
    default:
      return "outline" as const;
  }
}

function statusLabel(status: string) {
  return status.replace(/_/g, " ");
}

export function ClientProjectCard({ project, today }: ClientProjectCardProps) {
  const overdue =
    isPastPortalDate(project.deadline, today) &&
    isActiveProject(project.status);

  const total = project.milestones.length;
  const done = project.milestones.filter((m) => m.completed).length;
  const progress = total > 0 ? Math.round((done / total) * 100) : 0;

  return (
    <Link
      href={`/portal/projects/${project.id}`}
      data-interactive="true"
      className="group bg-card border-border transition-control hover:border-border-strong focus-visible:outline-ring block min-w-0 rounded-xl border p-4 shadow-(--shadow-panel) hover:shadow-(--shadow-lift) focus-visible:outline-2 focus-visible:outline-offset-2"
    >
      <div className="mb-3 flex items-start gap-2">
        <h3 className="text-foreground min-w-0 flex-1 text-sm font-semibold wrap-anywhere">
          {project.name}
        </h3>
        <Badge
          dot
          variant={getStatusBadgeVariant(project.status)}
          className="whitespace-nowrap capitalize"
        >
          {statusLabel(project.status)}
        </Badge>
        <ChevronRight
          aria-hidden="true"
          className="text-muted-foreground size-4 shrink-0 transition-transform group-hover:translate-x-0.5"
        />
      </div>

      <div className="text-muted-foreground mb-3 flex flex-wrap items-center gap-2 text-xs">
        <span className="tabular-nums">
          Due {formatPortalDate(project.deadline)}
        </span>
        {overdue && (
          <Badge dot variant="error" size="sm">
            Overdue
          </Badge>
        )}
      </div>

      <div className="space-y-1.5">
        <div className="text-muted-foreground flex items-center justify-between text-xs tabular-nums">
          <span>Milestones</span>
          <span className="text-foreground font-medium">
            {done}/{total}
          </span>
        </div>
        <div className="bg-muted h-1.5 w-full overflow-hidden rounded-full">
          <div
            className="portal-accent-fill h-full rounded-full transition-[width] duration-200"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      {project.status === "completed" ? (
        <div className="portal-accent-text mt-4 inline-flex items-center gap-1 text-xs font-medium">
          Need revisions? Request a follow-up
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </div>
      ) : null}
    </Link>
  );
}
