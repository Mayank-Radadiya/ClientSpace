import { ArrowUpRight, Check, Circle, Clock3 } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { TimelineData } from "../server/timeline";

const statusStyles = {
  done: {
    title: "Completed",
    variant: "success",
    dot: "border-success/40 bg-success-soft text-success",
    Icon: Check,
  },
  in_progress: {
    title: "In progress",
    variant: "warning",
    dot: "portal-accent-border bg-card text-foreground",
    Icon: Clock3,
  },
  todo: {
    title: "Not started",
    variant: "outline",
    dot: "border-border bg-muted text-muted-foreground",
    Icon: Circle,
  },
} as const;

const dateFormat = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeZone: "UTC",
});
const timelinePath = "/portal/timeline";
const pageLink =
  "text-foreground rounded-sm font-medium underline decoration-[color:var(--portal-accent,var(--primary))] underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export function MilestoneTimeline({
  data,
  page,
}: {
  data: TimelineData;
  page: number;
}) {
  if (!data.items.length) {
    return (
      <div className="bg-card border-border space-y-2 rounded-xl border p-6 shadow-(--shadow-panel)">
        <p className="text-foreground text-sm font-semibold">
          {page === 1
            ? "No milestones to show yet"
            : "No milestones on this page"}
        </p>
        {page === 1 ? (
          <p className="text-muted-foreground text-sm">
            Project milestones will appear here once your team adds them.
          </p>
        ) : (
          <Link className={`${pageLink} text-sm`} href={timelinePath}>
            Back to the first page
          </Link>
        )}
      </div>
    );
  }

  const groups = new Map<
    string,
    { projectName: string; items: TimelineData["items"] }
  >();
  for (const item of data.items) {
    const group = groups.get(item.projectId) ?? {
      projectName: item.projectName,
      items: [],
    };
    group.items.push(item);
    groups.set(item.projectId, group);
  }

  return (
    <div className="space-y-5">
      {Array.from(groups, ([projectId, { projectName, items }]) => (
        <section
          key={projectId}
          className="bg-card border-border min-w-0 space-y-5 rounded-xl border p-5 shadow-(--shadow-panel) sm:p-6"
        >
          <div className="border-border flex items-center justify-between gap-3 border-b pb-3.5">
            <h2 className="text-base font-semibold wrap-break-word">
              <Link
                href={`/portal/projects/${projectId}`}
                className={`${pageLink} inline-flex items-center gap-1`}
              >
                {projectName}
                <ArrowUpRight
                  className="text-muted-foreground size-3.5 shrink-0"
                  aria-hidden="true"
                />
              </Link>
            </h2>
            <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
              {items.length} {items.length === 1 ? "milestone" : "milestones"}
            </span>
          </div>

          <ol className="border-border ms-3 border-s">
            {items.map((milestone) => {
              const status = statusStyles[milestone.status];
              const completedAt =
                milestone.status === "done" ? milestone.completedAt : null;
              const date =
                completedAt ?? milestone.dueDate ?? milestone.startDate;
              const dateLabel = completedAt
                ? "Completed"
                : milestone.dueDate
                  ? "Due"
                  : "Starts";

              return (
                <li
                  key={milestone.id}
                  className="relative min-w-0 space-y-1 ps-6 pb-5 last:pb-0"
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "absolute -start-3 top-0.5 flex size-6 items-center justify-center rounded-full border",
                      status.dot,
                    )}
                  >
                    <status.Icon className="size-3.5" />
                  </span>
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <h3 className="text-foreground min-w-0 text-sm font-medium wrap-break-word">
                      {milestone.title}
                    </h3>
                    <Badge dot size="sm" variant={status.variant}>
                      {status.title}
                    </Badge>
                  </div>
                  <p className="text-muted-foreground text-xs tabular-nums">
                    {date ? (
                      <>
                        {dateLabel}{" "}
                        <time
                          dateTime={
                            date instanceof Date ? date.toISOString() : date
                          }
                        >
                          {dateFormat.format(new Date(date))}
                        </time>
                      </>
                    ) : (
                      "No date scheduled"
                    )}
                  </p>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
      {(page > 1 || data.hasMore) && (
        <nav
          aria-label="Milestone timeline pages"
          className="flex flex-wrap items-center gap-3 text-sm tabular-nums"
        >
          {page > 1 && (
            <Button variant="outline" size="sm" asChild>
              <Link
                href={
                  page === 2 ? timelinePath : `${timelinePath}?page=${page - 1}`
                }
                rel="prev"
              >
                Previous page
              </Link>
            </Button>
          )}
          <span className="text-muted-foreground text-xs">Page {page}</span>
          {data.hasMore && (
            <Button variant="outline" size="sm" asChild>
              <Link href={`${timelinePath}?page=${page + 1}`} rel="next">
                Next page
              </Link>
            </Button>
          )}
        </nav>
      )}
    </div>
  );
}
