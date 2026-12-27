import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  Clock,
  TrendingUp,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

type ProjectStats = {
  total: number;
  inProgress: number;
  completed: number;
  overdue: number;
};

const grid = "grid grid-cols-2 gap-3 lg:grid-cols-5";
const panel =
  "bg-card flex min-h-20 lg:min-h-24 flex-col gap-2 rounded-(--radius-panel) border p-3 shadow-(--shadow-panel)";

export function ProjectsStats({ stats }: { stats: ProjectStats }) {
  const completion = stats.total
    ? Math.round((stats.completed / stats.total) * 100)
    : 0;
  const metrics = [
    { label: "Total projects", value: stats.total, icon: BarChart3 },
    { label: "In progress", value: stats.inProgress, icon: TrendingUp },
    { label: "Completed", value: stats.completed, icon: CheckCircle2 },
    { label: "Overdue", value: stats.overdue, icon: AlertCircle },
    { label: "Completion rate", value: `${completion}%`, icon: Clock },
  ];

  return (
    <dl className={grid}>
      {metrics.map(({ label, value, icon: Icon }, index) => (
        <div
          key={label}
          className={cn(panel, index === 4 && "col-span-2 lg:col-span-1")}
        >
          <dt className="text-muted-foreground flex items-center justify-between gap-2 text-xs">
            {label}
            <Icon aria-hidden className="size-4 shrink-0" />
          </dt>
          <dd className="text-xl leading-none font-semibold tracking-tight tabular-nums">
            {value}
          </dd>
          {index === 4 && (
            <div
              className="bg-muted mt-auto h-[3px] overflow-hidden rounded-full"
              aria-hidden
            >
              <div
                className="h-full origin-left bg-(--accent-blue) duration-(--duration-slow) motion-safe:transition-transform"
                style={{ transform: `scaleX(${completion / 100})` }}
              />
            </div>
          )}
        </div>
      ))}
    </dl>
  );
}

export function ProjectsStatsSkeleton() {
  return (
    <div aria-hidden className={grid}>
      {Array.from({ length: 5 }, (_, index) => (
        <div
          key={index}
          className={cn(panel, index === 4 && "col-span-2 lg:col-span-1")}
        >
          <div className="flex justify-between">
            <Skeleton className="h-4 w-16" />
            <Skeleton className="size-4" />
          </div>
          <Skeleton className="h-5 w-9" />
          {index === 4 && <Skeleton className="mt-auto h-[3px] w-full" />}
        </div>
      ))}
    </div>
  );
}
