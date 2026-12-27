"use client";

import Link from "next/link";
import { ChevronRight, FolderOpen } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { QueryError } from "@/components/global/QueryError";
import { cn } from "@/lib/utils";
import type { RouterOutputs } from "@/trpc/client";
import { summarizeRecentProjectStatuses } from "../lib/dashboard-metrics";

type RecentProjectsQuery = {
  data?: RouterOutputs["dashboard"]["getRecentProjects"];
  isLoading: boolean;
  isError: boolean;
  isFetching: boolean;
  refetch: () => unknown;
};

const projectStatus: Record<
  string,
  {
    label: string;
    variant: "secondary" | "info" | "warning" | "success";
    fill: string;
  }
> = {
  not_started: {
    label: "Not started",
    variant: "secondary",
    fill: "bg-muted-foreground",
  },
  in_progress: { label: "In progress", variant: "info", fill: "bg-primary" },
  review: { label: "In review", variant: "warning", fill: "bg-warning" },
  completed: { label: "Completed", variant: "success", fill: "bg-success" },
  on_hold: { label: "On hold", variant: "info", fill: "bg-info" },
  archived: {
    label: "Archived",
    variant: "secondary",
    fill: "bg-muted-foreground/60",
  },
};

const deadlineFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

function ProjectStatus({ status }: { status: string }) {
  return (
    <Badge dot variant={projectStatus[status]?.variant ?? "secondary"}>
      {projectStatus[status]?.label ?? status}
    </Badge>
  );
}

export function ProjectStatusBreakdown({
  query,
}: {
  query: RecentProjectsQuery;
}) {
  const projects = query.data ?? [];
  const { scopeLabel, slices } = summarizeRecentProjectStatuses(projects);
  return (
    <Card className="min-w-0 p-4 sm:p-5">
      <h2 className="text-base font-semibold">Recent project status</h2>
      {query.isLoading ? (
        <Skeleton className="mt-4 h-44" />
      ) : query.isError || !query.data ? (
        <QueryError
          className="mt-3"
          message="Unable to load recent project status."
          onRetry={() => void query.refetch()}
          isRetrying={query.isFetching}
        />
      ) : projects.length === 0 ? (
        <p className="text-muted-foreground mt-2 text-sm">
          No recent projects to summarize.
        </p>
      ) : (
        <>
          <p className="text-muted-foreground mt-1 text-xs">{scopeLabel}</p>
          <ul className="mt-4 space-y-3">
            {slices.map(({ name, value }) => (
              <li key={name}>
                <div className="mb-1 flex items-center justify-between gap-2 text-sm">
                  <span className="text-muted-foreground">
                    {projectStatus[name]?.label ?? name}
                  </span>
                  <span className="font-medium tabular-nums">{value}</span>
                </div>
                <div
                  aria-hidden="true"
                  className="bg-muted h-1.5 overflow-hidden rounded-full"
                >
                  <div
                    className={cn(
                      "h-full rounded-full",
                      projectStatus[name]?.fill ?? "bg-foreground",
                    )}
                    style={{ width: `${(100 * value) / projects.length}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

export function DashboardProjects({ query }: { query: RecentProjectsQuery }) {
  const projects = query.data ?? [];
  return (
    <Card className="min-w-0">
      <header className="flex flex-wrap items-center justify-between gap-2 p-4 sm:px-5">
        <h2 className="text-base font-semibold">Recent projects</h2>
        {projects.length > 0 && !query.isError && (
          <Link
            href="/projects"
            className={buttonVariants({
              variant: "outline",
              size: "sm",
              className: "pointer-coarse:min-h-11 pointer-coarse:min-w-11",
            })}
          >
            All projects{" "}
            <ChevronRight aria-hidden="true" className="size-3.5" />
          </Link>
        )}
      </header>
      {query.isLoading ? (
        <Skeleton className="mx-4 mb-4 h-40" />
      ) : query.isError || !query.data ? (
        <QueryError
          className="px-4 pb-4 sm:px-5"
          message="Unable to load recent projects."
          onRetry={() => void query.refetch()}
          isRetrying={query.isFetching}
        />
      ) : projects.length === 0 ? (
        <div className="mx-4 mb-4 flex items-start gap-3 rounded-lg border p-4 sm:mx-5">
          <FolderOpen
            aria-hidden="true"
            className="text-muted-foreground size-5 shrink-0"
          />
          <div>
            <p className="text-sm font-medium">No projects yet</p>
            <p className="text-muted-foreground mt-1 text-sm">
              Add a client and start a project to track deadlines and progress
              here.
            </p>
          </div>
        </div>
      ) : (
        <>
          <div className="hidden sm:block">
            <Table>
              <TableHeader className="bg-muted/60">
                <TableRow>
                  <TableHead scope="col" className="w-full px-5">
                    Project
                  </TableHead>
                  <TableHead scope="col">Deadline</TableHead>
                  <TableHead scope="col" className="pr-5 text-right">
                    Status
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {projects.map((project) => (
                  <TableRow key={project.id}>
                    <TableCell className="px-5 py-3 whitespace-normal">
                      <Link
                        href={`/projects/${project.id}`}
                        className="font-medium wrap-anywhere hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:items-center"
                      >
                        {project.name}
                      </Link>
                      <p className="text-muted-foreground mt-0.5 text-xs wrap-anywhere">
                        {project.clientName}
                      </p>
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs tabular-nums">
                      {project.deadline ? (
                        <time dateTime={project.deadline}>
                          {deadlineFormat.format(new Date(project.deadline))}
                        </time>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell className="pr-5 text-right">
                      <ProjectStatus status={project.status} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <ul className="divide-y border-t sm:hidden">
            {projects.map((project) => (
              <li key={project.id} className="space-y-2 px-4 py-3">
                <Link
                  href={`/projects/${project.id}`}
                  className="text-sm font-medium wrap-anywhere hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:items-center"
                >
                  {project.name}
                </Link>
                <p className="text-muted-foreground text-xs wrap-anywhere">
                  {project.clientName}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <ProjectStatus status={project.status} />
                  {project.deadline && (
                    <time
                      dateTime={project.deadline}
                      className="text-muted-foreground text-xs tabular-nums"
                    >
                      Due {deadlineFormat.format(new Date(project.deadline))}
                    </time>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}
