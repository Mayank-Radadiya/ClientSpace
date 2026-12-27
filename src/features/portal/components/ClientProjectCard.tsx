import Link from "next/link";
import { format } from "date-fns";
import { ArrowRight, ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";

type Milestone = { id: string; completed: boolean };

interface ClientProjectCardProps {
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

export function ClientProjectCard({ project }: ClientProjectCardProps) {
  const deadlineDate = new Date(project.deadline);
  const overdue =
    deadlineDate < new Date() &&
    project.status !== "completed" &&
    project.status !== "archived";

  const total = project.milestones.length;
  const done = project.milestones.filter((m) => m.completed).length;
  const progress = total > 0 ? Math.round((done / total) * 100) : 0;

  return (
    <Link
      href={`/portal/projects/${project.id}`}
      className="bg-card hover:bg-muted/40 focus-visible:outline-ring block min-w-0 rounded-xl border p-4 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
    >
      <div className="mb-3 flex items-start gap-2">
        <h3 className="min-w-0 flex-1 text-sm font-semibold wrap-anywhere">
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
          className="text-muted-foreground size-4 shrink-0"
        />
      </div>

      <div className="text-muted-foreground mb-3 flex flex-wrap items-center gap-2 text-sm">
        <span className="tabular-nums">
          Due {format(deadlineDate, "MMM d, yyyy")}
        </span>
        {overdue && (
          <Badge dot variant="error">
            Overdue
          </Badge>
        )}
      </div>

      <div className="space-y-2">
        <div className="text-muted-foreground flex items-center justify-between text-xs">
          <span>Milestones</span>
          <span className="tabular-nums">
            {done}/{total}
          </span>
        </div>
        <Progress value={progress} />
      </div>

      {project.status === "completed" ? (
        <div className="text-primary mt-4 inline-flex items-center text-sm font-medium">
          Need revisions? Request a follow-up
          <ArrowRight className="ml-1 h-4 w-4" />
        </div>
      ) : null}
    </Link>
  );
}
