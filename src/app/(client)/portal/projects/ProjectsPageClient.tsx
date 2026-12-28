"use client";

import { useState } from "react";
import Link from "next/link";
import {
  formatPortalDate,
  isPastPortalDate,
} from "@/features/portal/lib/calendar";
import { isActiveProject } from "@/features/portal/lib/project-status";
import {
  AlertTriangle,
  ArrowRight,
  ChevronRight,
  FolderKanban,
  Search,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type Milestone = { id: string; completed: boolean; title: string | null };
type Project = {
  id: string;
  name: string;
  status: string;
  deadline: string | Date;
  description?: string | null;
  milestones: Milestone[];
};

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

function calcProgress(milestones: Milestone[]) {
  const total = milestones.length;
  const done = milestones.filter((m) => m.completed).length;
  return {
    total,
    done,
    percent: total > 0 ? Math.round((done / total) * 100) : 0,
  };
}

const STATUS_FILTERS = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "review", label: "Review" },
  { value: "completed", label: "Completed" },
  { value: "on_hold", label: "On hold" },
] as const;

export function ProjectsPageClient({
  projects,
  today,
}: {
  projects: Project[];
  today: string;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<string>("all");

  const filtered = projects.filter((p) => {
    const matchSearch =
      !search ||
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      (p.description ?? "").toLowerCase().includes(search.toLowerCase());
    const matchFilter =
      filter === "all" ||
      (filter === "active" ? isActiveProject(p.status) : p.status === filter);
    return matchSearch && matchFilter;
  });

  const hasActiveFilter = Boolean(search.trim()) || filter !== "all";

  return (
    <div className="space-y-6">
      <header className="border-border border-b pb-5">
        <h1 className="text-foreground text-2xl font-semibold tracking-tight">
          Projects
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Track milestones, deadlines, and deliverables across your projects.
        </p>
      </header>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-sm">
          <Search
            aria-hidden="true"
            className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2"
          />
          <Input
            type="search"
            aria-label="Search projects"
            placeholder="Search projects…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>

        <div
          role="group"
          aria-label="Filter projects by status"
          className="flex flex-wrap items-center gap-1.5"
        >
          {STATUS_FILTERS.map(({ value, label }) => {
            const active = filter === value;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(value)}
                className={cn(
                  "transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background inline-flex min-h-8 cursor-pointer items-center rounded-full border px-3 py-1 text-xs font-medium whitespace-nowrap focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none active:scale-[0.98] pointer-coarse:min-h-11",
                  active
                    ? "portal-accent-bg border-transparent shadow-(--shadow-control)"
                    : "border-border bg-card text-muted-foreground hover:border-border-strong hover:text-foreground",
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="border-border bg-card flex flex-col items-center justify-center gap-3 rounded-xl border p-8 text-center shadow-(--shadow-panel)">
          <span className="bg-muted text-muted-foreground flex size-10 items-center justify-center rounded-lg">
            <FolderKanban className="size-5" aria-hidden="true" />
          </span>
          <div className="space-y-1">
            <p className="text-foreground text-sm font-medium">
              {projects.length === 0
                ? "No projects yet"
                : "No projects match your filters"}
            </p>
            <p className="text-muted-foreground text-xs">
              {projects.length === 0
                ? "Projects will appear here once your agency shares them with you."
                : "Try adjusting your search query or status filter."}
            </p>
          </div>
          {hasActiveFilter && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setSearch("");
                setFilter("all");
              }}
            >
              Clear filters
            </Button>
          )}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((project) => {
            const overdue =
              isPastPortalDate(project.deadline, today) &&
              isActiveProject(project.status);
            const { done, total, percent } = calcProgress(project.milestones);

            return (
              <Link
                key={project.id}
                href={`/portal/projects/${project.id}`}
                data-interactive="true"
                className="group bg-card border-border transition-control hover:border-border-strong flex min-w-0 flex-col justify-between rounded-xl border p-5 shadow-(--shadow-panel) hover:shadow-(--shadow-lift)"
              >
                <div>
                  <div className="mb-2.5 flex items-start justify-between gap-3">
                    <h2 className="text-foreground min-w-0 flex-1 text-base font-semibold wrap-anywhere">
                      {project.name}
                    </h2>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Badge
                        dot
                        variant={getStatusBadgeVariant(project.status)}
                        className="capitalize"
                      >
                        {statusLabel(project.status)}
                      </Badge>
                      <ChevronRight
                        aria-hidden="true"
                        className="text-muted-foreground size-4 transition-transform group-hover:translate-x-0.5"
                      />
                    </div>
                  </div>

                  {project.description && (
                    <p className="text-muted-foreground mb-4 line-clamp-2 text-sm leading-relaxed">
                      {project.description}
                    </p>
                  )}
                </div>

                <div className="space-y-3.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {overdue && (
                      <AlertTriangle
                        className="text-danger size-3.5 shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    <span
                      className={cn(
                        "text-muted-foreground tabular-nums",
                        overdue && "text-danger font-medium",
                      )}
                    >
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
                      <span>
                        Milestones ({done}/{total})
                      </span>
                      <span className="text-foreground font-medium">
                        {percent}%
                      </span>
                    </div>
                    <div className="bg-muted h-1.5 w-full overflow-hidden rounded-full">
                      <div
                        className="portal-accent-fill h-full rounded-full transition-[width] duration-200"
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                  </div>

                  {project.status === "completed" && (
                    <div className="portal-accent-text inline-flex items-center gap-1 pt-1 text-xs font-medium">
                      View project
                      <ArrowRight className="size-3.5" aria-hidden="true" />
                    </div>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
