"use client";

import { useState, useMemo, useEffect, useDeferredValue } from "react";
import { motion } from "motion/react";
import { trpc, type RouterOutputs } from "@/lib/trpc/client";
import { ProjectCard } from "@/features/projects/components/project-card/ProjectCard";
import {
  ProjectsHeader,
  type FilterState,
} from "@/features/projects/components/ProjectsHeader";
import {
  ProjectsStats,
  ProjectsStatsSkeleton,
} from "@/features/projects/components/ProjectsStats";
import { CreateProjectDialog } from "@/features/projects/components/createProject/CreateProjectDialog";
import { EmptyProjects } from "@/features/projects/components/EmptyProjects";
import { PlanLimitBanner } from "@/features/projects/components/PlanLimitBanner";
import { cn } from "@/lib/utils";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { formatProjectsCsv } from "../lib/projects-csv";
import { ProjectCardSkeleton } from "./project-card/ProjectCardSkeleton";

// ─── Types ────────────────────────────────────────────────────────────

type ViewMode = "grid" | "list";

type ProjectListProps = {
  bootstrap?: RouterOutputs["project"]["getBootstrap"];
  userRole?: string;
};

const emptyFilters: FilterState = {
  search: "",
  status: [],
  priority: [],
  overdue: false,
};

// ─── Main Component ───────────────────────────────────────────────────

export function ProjectList({ bootstrap, userRole }: ProjectListProps) {
  const [filters, setFilters] = useState<FilterState>(emptyFilters);
  const [viewMode, setViewMode] = useState<ViewMode>("grid");

  // Hydrate from localStorage after mount to avoid SSR/client mismatch
  useEffect(() => {
    const stored = localStorage.getItem(
      "projects-view-mode",
    ) as ViewMode | null;
    if (stored === "list" || stored === "grid") setViewMode(stored);
  }, []);

  const handleViewModeChange = (mode: ViewMode) => {
    setViewMode(mode);
    try {
      localStorage.setItem("projects-view-mode", mode);
    } catch {
      // ignore storage errors
    }
  };
  const [createOpen, setCreateOpen] = useState(false);

  const [exporting, setExporting] = useState(false);
  const utils = trpc.useUtils();
  const search = useDeferredValue(filters.search.trim());
  const input = { ...filters, search, limit: 50 };
  const isFiltering = Boolean(
    search ||
    filters.status.length ||
    filters.priority.length ||
    filters.overdue,
  );
  const clientQuery = trpc.project.getBootstrap.useQuery(
    {},
    { initialData: bootstrap, enabled: !bootstrap },
  );
  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    isLoading,
    isError,
    refetch,
  } = trpc.project.getAll.useInfiniteQuery(input, {
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    initialData:
      !isFiltering && bootstrap
        ? { pages: [bootstrap.firstPage], pageParams: [undefined] }
        : undefined,
  });

  const projects = useMemo(
    () => data?.pages.flatMap((page) => page.projects) ?? [],
    [data],
  );

  async function exportProjects() {
    setExporting(true);
    try {
      const rows: typeof projects = [];
      let cursor: string | undefined;
      do {
        const page = await utils.project.getAll.fetch({
          ...filters,
          limit: 100,
          cursor,
        });
        rows.push(...page.projects);
        cursor = page.nextCursor;
      } while (cursor);
      const url = URL.createObjectURL(
        new Blob([formatProjectsCsv(rows)], { type: "text/csv;charset=utf-8" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = "projects.csv";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch {
      toast.error("Could not export projects. Try again.");
    } finally {
      setExporting(false);
    }
  }

  const stats = useMemo(
    () => ({
      total: projects.length,
      inProgress: projects.filter((p) => p.status === "in_progress").length,
      completed: projects.filter((p) => p.status === "completed").length,
      overdue: projects.filter((p) => p.isOverdue).length,
    }),
    [projects],
  );

  const activeCount = useMemo(
    () =>
      projects.filter(
        (p) => p.status === "in_progress" || p.status === "review",
      ).length,
    [projects],
  );

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of projects) {
      counts[p.status] = (counts[p.status] ?? 0) + 1;
    }
    return counts;
  }, [projects]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <ProjectsHeader
        filters={filters}
        onFiltersChange={setFilters}
        viewMode={viewMode}
        onViewModeChange={handleViewModeChange}
        totalCount={projects.length}
        activeCount={activeCount}
        overdueCount={stats.overdue}
        statusCounts={statusCounts}
        onExportClick={exportProjects}
        exportDisabled={exporting || projects.length === 0 || isError}
        onCreateClick={
          userRole === "client" || clientQuery.isError
            ? undefined
            : () => setCreateOpen(true)
        }
      />

      {clientQuery.isError && projects.length > 0 && (
        <div role="alert" className="flex items-center gap-3 text-sm">
          Could not load project clients.
          <Button
            variant="outline"
            size="sm"
            onClick={() => void clientQuery.refetch()}
          >
            Retry
          </Button>
        </div>
      )}

      {/* Plan limit banner — shows at ≥80% of free-tier project limit */}
      <PlanLimitBanner
        current={projects.length}
        limit={3}
        feature="Projects"
        className="mb-4"
      />

      {/* Create dialog */}
      <CreateProjectDialog
        clients={clientQuery.data?.clients ?? []}
        open={createOpen}
        onOpenChange={setCreateOpen}
      />

      {/* Stats */}
      {isLoading ? (
        <ProjectsStatsSkeleton />
      ) : (
        projects.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              type: "spring",
              stiffness: 100,
              damping: 20,
              delay: 0.15,
            }}
          >
            <ProjectsStats stats={stats} />
          </motion.div>
        )
      )}

      {/* Loading state */}
      {isLoading ? (
        <div
          suppressHydrationWarning
          className={cn(
            "grid w-full gap-4",
            viewMode === "grid"
              ? "grid-cols-[repeat(auto-fill,minmax(min(100%,340px),1fr))]"
              : "grid-cols-1",
          )}
        >
          {Array.from({ length: 4 }).map((_: unknown, i: number) => (
            <ProjectCardSkeleton key={i} viewMode={viewMode} />
          ))}
        </div>
      ) : isError && !projects.length ? (
        <div role="alert" className="space-y-3 rounded-xl border p-5">
          <p>Could not load projects.</p>
          <Button variant="outline" onClick={() => void refetch()}>
            Retry
          </Button>
        </div>
      ) : projects.length > 0 ? (
        <>
          <div
            suppressHydrationWarning
            className={cn(
              "grid w-full gap-4",
              viewMode === "grid"
                ? "grid-cols-[repeat(auto-fill,minmax(min(100%,340px),1fr))]"
                : "grid-cols-1",
            )}
          >
            {projects.map((project, idx) => (
              <motion.div
                key={project.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  type: "spring",
                  stiffness: 260,
                  damping: 22,
                  delay: 0.06 + idx * 0.04,
                }}
              >
                <ProjectCard
                  project={project}
                  viewMode={viewMode}
                  canManage={userRole !== "client"}
                  canInvoice={userRole === "owner" || userRole === "admin"}
                />
              </motion.div>
            ))}
          </div>

          {/* Load more */}
          {hasNextPage && (
            <div className="flex flex-col items-center gap-2 pt-2">
              {isFetchNextPageError && (
                <p role="alert" className="text-sm">
                  Could not load more projects.
                </p>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() => fetchNextPage()}
                disabled={isFetchingNextPage || !hasNextPage}
              >
                {isFetchingNextPage ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Loading…
                  </>
                ) : isFetchNextPageError ? (
                  "Retry"
                ) : (
                  "Load more"
                )}
              </Button>
            </div>
          )}
        </>
      ) : (
        /* Empty state */
        <EmptyProjects
          isFiltered={!!isFiltering}
          onCreateClick={
            !isFiltering && userRole !== "client" && !clientQuery.isError
              ? () => setCreateOpen(true)
              : undefined
          }
          onClearFilters={
            isFiltering
              ? () => {
                  setFilters(emptyFilters);
                }
              : undefined
          }
        />
      )}
    </div>
  );
}
