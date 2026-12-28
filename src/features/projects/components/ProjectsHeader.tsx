"use client";

import { useState, useEffect, useRef } from "react";
import {
  Search,
  SlidersHorizontal,
  X,
  Download,
  Plus,
  LayoutGrid,
  List,
} from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  PROJECT_STATUSES,
  PROJECT_PRIORITIES,
  PRIORITY_LABELS,
} from "../schemas";

export type FilterState = {
  search: string;
  status: (typeof PROJECT_STATUSES)[number][];
  priority: (typeof PROJECT_PRIORITIES)[number][];
  overdue: boolean;
};

type StatusCounts = Record<string, number>;

type ProjectsHeaderProps = {
  filters: FilterState;
  onFiltersChange: (filters: FilterState) => void;
  viewMode: "grid" | "list";
  onViewModeChange: (mode: "grid" | "list") => void;
  totalCount?: number;
  activeCount?: number;
  overdueCount?: number;
  statusCounts?: StatusCounts;
  onCreateClick?: () => void;
  onExportClick: () => void;
  exportDisabled: boolean;
};

/* ─── Filter Tab config ──────────────────────────────────────────────── */

type FilterTab = { key: string; label: string };

const FILTER_TABS: FilterTab[] = [
  { key: "all", label: "All" },
  { key: "not_started", label: "Not started" },
  { key: "in_progress", label: "Active" },
  { key: "on_hold", label: "On hold" },
  { key: "completed", label: "Done" },
  { key: "overdue", label: "Overdue" },
  { key: "archived", label: "Archived" },
];

/* ─── Component ──────────────────────────────────────────────────────── */

export function ProjectsHeader({
  filters,
  onFiltersChange,
  viewMode,
  onViewModeChange,
  totalCount,
  activeCount,
  overdueCount,
  statusCounts,
  onCreateClick,
  onExportClick,
  exportDisabled,
}: ProjectsHeaderProps) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  const activeTab = filters.overdue ? "overdue" : (filters.status[0] ?? "all");

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        searchRef.current?.focus();
      }
      if (e.key === "Escape") {
        searchRef.current?.blur();
        setFiltersOpen(false);
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, []);

  const handleTabClick = (tabKey: string) => {
    if (tabKey === "all" || tabKey === "overdue") {
      onFiltersChange({
        ...filters,
        overdue: tabKey === "overdue",
        status: [],
      });
    } else {
      onFiltersChange({
        ...filters,
        overdue: false,
        status: [tabKey as (typeof PROJECT_STATUSES)[number]],
      });
    }
  };

  const handlePriorityToggle = (
    priority: (typeof PROJECT_PRIORITIES)[number],
  ) => {
    const newPriorities = filters.priority.includes(priority)
      ? filters.priority.filter((p) => p !== priority)
      : [...filters.priority, priority];
    onFiltersChange({ ...filters, priority: newPriorities });
  };

  const clearFilters = () => {
    onFiltersChange({ search: "", status: [], priority: [], overdue: false });
  };

  const activeFilterCount =
    filters.status.length + filters.priority.length + Number(filters.overdue);

  const getTabCount = (tabKey: string) => {
    if (tabKey === "all") return totalCount;
    if (tabKey === "overdue") return overdueCount;
    return statusCounts ? (statusCounts[tabKey] ?? 0) : undefined;
  };

  const filterButton =
    "hover:bg-muted inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md border border-transparent px-2.5 text-sm whitespace-nowrap pointer-coarse:min-h-11 motion-safe:transition-[background-color,border-color,color] duration-(--duration-fast) ease-(--ease-out-quart)";
  const selected =
    "border-(--accent-blue) bg-(--accent-blue-soft) text-(--link) hover:bg-(--accent-blue-soft)";

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Projects</h1>
          {totalCount !== undefined && (
            <p className="text-muted-foreground mt-1 flex flex-wrap gap-x-3 text-sm tabular-nums">
              <span>
                {totalCount} {totalCount === 1 ? "project" : "projects"}
              </span>
              <span>{activeCount} active</span>
              {!!overdueCount && (
                <span className="text-destructive">{overdueCount} overdue</span>
              )}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 pointer-coarse:[&_a]:min-h-11 pointer-coarse:[&_button]:min-h-11">
          <Button
            variant="ghost"
            asChild
            className="px-1 text-xs text-(--link) sm:px-3 sm:text-sm"
          >
            <Link href="/projects/templates">Project templates</Link>
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={onExportClick}
            disabled={exportDisabled}
          >
            <Download /> Export
          </Button>
          {onCreateClick && (
            <Button
              type="button"
              id="new-project-btn"
              aria-haspopup="dialog"
              onClick={onCreateClick}
            >
              <Plus /> New project
            </Button>
          )}
        </div>
      </header>

      <div className="bg-card space-y-2 rounded-(--radius-panel) border p-3 shadow-(--shadow-panel)">
        <div className="flex flex-wrap items-center gap-2">
          <div className="group relative min-w-0 flex-[1_1_16rem]">
            <Search
              aria-hidden
              className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2 group-focus-within:text-(--link)"
            />
            <Input
              ref={searchRef}
              id="projects-search"
              type="search"
              aria-label="Search projects"
              placeholder="Search by name, client, or tag"
              value={filters.search}
              maxLength={200}
              onChange={(e) =>
                onFiltersChange({ ...filters, search: e.target.value })
              }
              className="h-10 border-(--control) pr-12 pl-9 pointer-coarse:min-h-11 [&::-webkit-search-cancel-button]:hidden"
            />
            <div className="absolute inset-y-0 right-0 flex items-center">
              {filters.search ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Clear search"
                  onClick={() => onFiltersChange({ ...filters, search: "" })}
                >
                  <X />
                </Button>
              ) : (
                <kbd
                  aria-hidden
                  className="text-muted-foreground mr-2 rounded border px-1.5 py-0.5 font-mono text-xs"
                >
                  ⌘K
                </kbd>
              )}
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            className="border-(--control) pointer-coarse:min-h-11"
            id="filters-btn"
            aria-expanded={filtersOpen}
            aria-controls={filtersOpen ? "project-filters" : undefined}
            onClick={() => setFiltersOpen(!filtersOpen)}
          >
            <SlidersHorizontal /> Filters
            {!!activeFilterCount && (
              <span className="text-(--link) tabular-nums">
                {activeFilterCount}
              </span>
            )}
          </Button>
          <div
            className="flex gap-0.5 rounded-md border p-0.5"
            role="group"
            aria-label="Project layout"
          >
            {(["grid", "list"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                id={`view-mode-${mode}`}
                onClick={() => onViewModeChange(mode)}
                aria-label={`${mode} view`}
                aria-pressed={viewMode === mode}
                className={cn(
                  filterButton,
                  "focus-visible:ring-ring/70 focus-visible:ring-offset-background justify-center focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none pointer-coarse:min-w-11",
                  viewMode === mode && selected,
                )}
              >
                {mode === "grid" ? (
                  <LayoutGrid className="size-4" />
                ) : (
                  <List className="size-4" />
                )}
              </button>
            ))}
          </div>
        </div>

        <div
          className="flex flex-wrap gap-1 pt-1"
          role="group"
          aria-label="Project status"
        >
          {FILTER_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              aria-pressed={activeTab === tab.key}
              onClick={() => handleTabClick(tab.key)}
              className={cn(
                filterButton,
                "focus-visible:ring-ring/70 focus-visible:ring-offset-background focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none",
                activeTab === tab.key ? selected : "text-muted-foreground",
              )}
            >
              {tab.label}
              <span className="text-muted-foreground text-xs tabular-nums">
                {getTabCount(tab.key)}
              </span>
            </button>
          ))}
        </div>

        {filtersOpen && (
          <div id="project-filters" className="space-y-2 border-t pt-3">
            <p
              className="text-muted-foreground text-xs font-medium"
              id="project-priority-label"
            >
              Priority
            </p>
            <div
              className="flex flex-wrap gap-1"
              role="group"
              aria-labelledby="project-priority-label"
            >
              {PROJECT_PRIORITIES.map((priority) => (
                <button
                  key={priority}
                  type="button"
                  aria-pressed={filters.priority.includes(priority)}
                  onClick={() => handlePriorityToggle(priority)}
                  className={cn(
                    filterButton,
                    "focus-visible:ring-ring/70 focus-visible:ring-offset-background focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none",
                    filters.priority.includes(priority)
                      ? selected
                      : "border-border text-muted-foreground",
                  )}
                >
                  {PRIORITY_LABELS[priority]}
                </button>
              ))}
            </div>
            {!!activeFilterCount && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={clearFilters}
              >
                Clear filters
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
