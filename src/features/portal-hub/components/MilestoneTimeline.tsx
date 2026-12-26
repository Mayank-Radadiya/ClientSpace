import { Check, Circle, Clock3 } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { TimelineData } from "../server/timeline";

const statusStyles = {
  done: {
    title: "Completed",
    variant: "success",
    dot: "border-success/40 bg-background text-success-foreground",
    Icon: Check,
  },
  in_progress: {
    title: "In progress",
    variant: "outline",
    dot: "border-primary/40 bg-background text-primary",
    Icon: Clock3,
  },
  todo: {
    title: "Not started",
    variant: "secondary",
    dot: "border-border bg-background text-muted-foreground",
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
      <div className="bg-card space-y-2 rounded-xl border p-5">
        <p className="text-sm font-medium">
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
    <>
      {Array.from(groups, ([projectId, { projectName, items }]) => (
        <section
          key={projectId}
          className="bg-card min-w-0 space-y-4 rounded-xl border p-4 sm:p-6"
        >
          <h2 className="font-semibold wrap-break-word">
            <Link href={`/portal/projects/${projectId}`} className={pageLink}>
              {projectName}
            </Link>
          </h2>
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
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <h3 className="min-w-0 text-sm font-medium wrap-break-word">
                      {milestone.title}
                    </h3>
                    <Badge variant={status.variant}>{status.title}</Badge>
                  </div>
                  <p className="text-muted-foreground text-sm tabular-nums">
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
          className="flex flex-wrap items-center gap-4 text-sm tabular-nums"
        >
          {page > 1 && (
            <Link
              href={
                page === 2 ? timelinePath : `${timelinePath}?page=${page - 1}`
              }
              className={pageLink}
              rel="prev"
            >
              Previous page
            </Link>
          )}
          <span className="text-muted-foreground">Page {page}</span>
          {data.hasMore && (
            <Link
              href={`${timelinePath}?page=${page + 1}`}
              className={pageLink}
              rel="next"
            >
              Next page
            </Link>
          )}
        </nav>
      )}
    </>
  );
}
