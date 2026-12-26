"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import {
  Search,
  SlidersHorizontal,
  X,
  Download,
  Plus,
  ArrowRight,
  LayoutGrid,
  List,
  Sparkles,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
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

type FilterTab = { key: string; label: string; color?: string };

const FILTER_TABS: FilterTab[] = [
  { key: "all", label: "All" },
  { key: "not_started", label: "Not Started" },
  { key: "in_progress", label: "Active", color: "var(--primary)" },
  { key: "on_hold", label: "On Hold", color: "var(--warning)" },
  { key: "completed", label: "Done", color: "var(--success)" },
  { key: "overdue", label: "Overdue", color: "var(--destructive)" },
  { key: "archived", label: "Archived" },
];

const PRIORITY_COLORS: Record<string, string> = {
  low: "var(--success)",
  medium: "var(--warning)",
  high: "var(--destructive)",
  urgent: "var(--destructive)",
};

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
  const [searchFocused, setSearchFocused] = useState(false);
  const [ctaHovered, setCtaHovered] = useState(false);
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

  return (
    <div className="space-y-5">
      {/* ─── Hero Title Row ──────────────────────────────────────── */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 200, damping: 24 }}
        className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"
      >
        <div>
          {/* Title with gradient */}
          <h1
            className="text-foreground leading-none font-black tracking-tight dark:bg-clip-text dark:text-transparent"
            style={{
              fontSize: "clamp(36px, 5vw, 52px)",
              backgroundImage: "var(--title-gradient)",
            }}
          >
            <style>{`
              :root { --title-gradient: none; }
              .dark { --title-gradient: linear-gradient(135deg, var(--foreground) 30%, color-mix(in srgb, var(--primary) 80%, transparent) 100%); }
            `}</style>
            Projects
          </h1>

          {/* Live stats line */}
          {totalCount !== undefined && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.15, duration: 0.4 }}
              className="mt-2.5 flex items-center gap-3"
            >
              <span
                className="text-muted-foreground text-[11px] tracking-[0.08em] uppercase"
                style={{
                  fontFamily: "var(--font-data, monospace)",
                }}
              >
                {totalCount} {totalCount === 1 ? "project" : "projects"}
              </span>
              <span className="text-muted-foreground">·</span>
              <span
                className="flex items-center gap-1.5 text-[11px] tracking-[0.08em] uppercase"
                style={{
                  color: "var(--primary)",
                  fontFamily: "var(--font-data, monospace)",
                }}
              >
                <span
                  className="h-1.5 w-1.5 animate-pulse rounded-full"
                  style={{ background: "var(--primary)" }}
                />
                {activeCount} active
              </span>
              {(overdueCount ?? 0) > 0 && (
                <>
                  <span className="text-muted-foreground">·</span>
                  <span
                    className="text-[11px] tracking-[0.08em] uppercase"
                    style={{
                      color: "var(--destructive)",
                      fontFamily: "var(--font-data, monospace)",
                    }}
                  >
                    {overdueCount} overdue
                  </span>
                </>
              )}
            </motion.div>
          )}
        </div>

        {/* Action group */}
        <div className="flex items-center gap-3">
          {/* Export button */}
          <button
            type="button"
            onClick={onExportClick}
            disabled={exportDisabled}
            className="text-muted-foreground hover:text-foreground flex h-[40px] items-center gap-2 rounded-xl border border-black/10 bg-black/5 px-4 text-[11px] tracking-[0.08em] uppercase transition-all duration-200 hover:border-black/20 hover:bg-black/10 disabled:opacity-50 dark:border-white/[0.08] dark:bg-white/[0.04] dark:hover:border-white/15 dark:hover:bg-white/[0.07]"
            style={{
              fontFamily: "var(--font-data, monospace)",
            }}
          >
            <Download className="h-3.5 w-3.5" />
            Export
          </button>

          {/* New Project CTA */}
          <button
            type="button"
            id="new-project-btn"
            onClick={onCreateClick}
            hidden={!onCreateClick}
            onMouseEnter={() => setCtaHovered(true)}
            onMouseLeave={() => setCtaHovered(false)}
            className="group relative flex h-[40px] items-center gap-2 overflow-hidden rounded-xl px-5 text-[12px] font-bold tracking-wide transition-all duration-300"
            style={{
              background: "var(--primary)",
              color: "var(--primary-foreground)",
              boxShadow: ctaHovered
                ? "0 0 0 1px color-mix(in srgb, var(--primary) 50%, transparent), 0 8px 32px color-mix(in srgb, var(--primary) 45%, transparent)"
                : "0 0 0 1px color-mix(in srgb, var(--primary) 30%, transparent), 0 4px 16px color-mix(in srgb, var(--primary) 25%, transparent)",
              transform: ctaHovered ? "translateY(-1px)" : "translateY(0)",
            }}
          >
            {/* Shimmer sweep */}
            <span
              className="pointer-events-none absolute inset-0 -translate-x-full skew-x-[-20deg] transition-transform duration-700"
              style={{
                background:
                  "linear-gradient(90deg, transparent, color-mix(in srgb, var(--card) 15%, transparent), transparent)",
                transform: ctaHovered
                  ? "translateX(200%) skewX(-20deg)"
                  : "translateX(-100%) skewX(-20deg)",
                transition: "transform 600ms ease",
              }}
            />
            <Sparkles className="h-3.5 w-3.5" />
            New Project
            <ArrowRight
              className="h-3.5 w-3.5 transition-transform duration-200"
              style={{
                transform: ctaHovered ? "translateX(3px)" : "translateX(0)",
              }}
            />
          </button>
        </div>
      </motion.div>

      {/* ─── Search + Filter Row ─────────────────────────────────── */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{
          type: "spring",
          stiffness: 200,
          damping: 24,
          delay: 0.07,
        }}
        className="flex flex-col gap-3 sm:flex-row sm:items-center"
      >
        {/* Search bar */}
        <div className="relative flex-1">
          <Search
            className={cn(
              "pointer-events-none absolute top-1/2 left-4 z-20 h-4 w-4 -translate-y-1/2 transition-colors duration-200",
              searchFocused ? "text-primary" : "text-muted-foreground",
            )}
          />
          <input
            ref={searchRef}
            id="projects-search"
            type="text"
            placeholder="Search by name, client, or tag..."
            value={filters.search}
            maxLength={200}
            onChange={(e) =>
              onFiltersChange({ ...filters, search: e.target.value })
            }
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setSearchFocused(false)}
            className={cn(
              "text-foreground h-[44px] w-full rounded-xl border-black/5 bg-black/[0.02] pr-16 pl-11 text-[12px] shadow-inner transition-all duration-200 outline-none dark:bg-white/[0.04]",
              searchFocused
                ? "border-primary/50 shadow-[0_0_0_3px_color-mix(in_srgb,_var(--primary)_12%,_transparent),0_4px_16px_rgba(0,0,0,0.1)]"
                : "border-black/10 dark:border-white/[0.08]",
            )}
            style={{
              fontFamily: "var(--font-data, monospace)",
            }}
          />
          <div className="absolute top-1/2 right-3 -translate-y-1/2">
            {filters.search ? (
              <button
                type="button"
                onClick={() => {
                  onFiltersChange({ ...filters, search: "" });
                  onFiltersChange({ ...filters, search: "" });
                }}
                className="text-muted-foreground hover:text-foreground rounded-lg p-1 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            ) : (
              !searchFocused && (
                <span
                  className="text-muted-foreground rounded-md border border-black/10 px-1.5 py-0.5 text-[10px] tracking-widest dark:border-white/[0.08]"
                  style={{
                    fontFamily: "var(--font-data, monospace)",
                  }}
                >
                  ⌘K
                </span>
              )
            )}
          </div>
        </div>

        {/* Filters + view toggle */}
        <div className="flex items-center gap-2">
          {/* Filters button */}
          <button
            type="button"
            id="filters-btn"
            onClick={() => setFiltersOpen(!filtersOpen)}
            className={cn(
              "flex h-[44px] items-center gap-2 rounded-xl border px-4 text-[11px] tracking-[0.08em] uppercase transition-all duration-200",
              filtersOpen || activeFilterCount > 0
                ? "border-primary/40 bg-primary/10 text-primary"
                : "text-muted-foreground hover:text-foreground border-black/10 bg-black/5 hover:border-black/20 dark:border-white/[0.08] dark:bg-white/[0.04] dark:hover:border-white/15",
            )}
            style={{
              fontFamily: "var(--font-data, monospace)",
            }}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Filters
            {activeFilterCount > 0 && (
              <span
                className="text-primary-foreground flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[10px] font-bold"
                style={{ background: "var(--primary)" }}
              >
                {activeFilterCount}
              </span>
            )}
          </button>

          {/* View mode toggle */}
          <div className="flex overflow-hidden rounded-xl border border-black/10 bg-black/5 dark:border-white/[0.08] dark:bg-white/[0.03]">
            {(["grid", "list"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                id={`view-mode-${mode}`}
                onClick={() => onViewModeChange(mode)}
                aria-label={`${mode} view`}
                aria-pressed={viewMode === mode}
                className={cn(
                  "hover:text-foreground flex h-[44px] w-[44px] items-center justify-center transition-all duration-200 hover:bg-black/10 dark:hover:bg-white/[0.06]",
                  viewMode === mode
                    ? "bg-primary/20 text-primary"
                    : "text-muted-foreground bg-transparent",
                )}
              >
                {mode === "grid" ? (
                  <LayoutGrid className="h-4 w-4" />
                ) : (
                  <List className="h-4 w-4" />
                )}
              </button>
            ))}
          </div>
        </div>
      </motion.div>

      {/* ─── Filter Tab Pills ─────────────────────────────────────── */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{
          type: "spring",
          stiffness: 200,
          damping: 24,
          delay: 0.12,
        }}
        className="flex flex-wrap gap-1.5"
      >
        {FILTER_TABS.map((tab) => {
          const isActive =
            activeTab === tab.key || (tab.key === "all" && activeTab === "all");
          const count = getTabCount(tab.key);
          const accentColor = tab.color ?? "var(--foreground)";

          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => handleTabClick(tab.key)}
              className={cn(
                "flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[11px] tracking-[0.06em] uppercase transition-all duration-200",
                isActive
                  ? tab.key === "all"
                    ? "text-foreground"
                    : ""
                  : "text-muted-foreground hover:text-foreground border-black/10 bg-black/5 hover:border-black/20 hover:bg-black/10 dark:border-white/[0.07] dark:bg-white/[0.04] dark:hover:border-white/15 dark:hover:bg-white/[0.06]",
              )}
              style={{
                fontFamily: "var(--font-data, monospace)",
                ...(isActive && {
                  background: `color-mix(in srgb, ${accentColor} 8.24%, transparent)`,
                  borderColor: `color-mix(in srgb, ${accentColor} 25.10%, transparent)`,
                  color: tab.key === "all" ? undefined : accentColor,
                  boxShadow: `0 0 12px color-mix(in srgb, ${accentColor} 6.27%, transparent)`,
                }),
              }}
            >
              {tab.color && isActive && (
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ background: accentColor }}
                />
              )}
              {tab.label}
              <span
                className={cn(
                  "text-[10px]",
                  isActive ? "" : "text-muted-foreground",
                )}
                style={{
                  color: isActive ? accentColor : undefined,
                  fontFamily: "var(--font-data, monospace)",
                }}
              >
                {count}
              </span>
            </button>
          );
        })}
      </motion.div>

      {/* ─── Priority Filter Panel ─────────────────────────────────── */}
      <AnimatePresence>
        {filtersOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden"
          >
            <div
              className="rounded-2xl border border-black/10 bg-white p-5 shadow-lg dark:border-white/[0.08] dark:bg-white/[0.03]"
              style={{
                backdropFilter: "blur(12px)",
              }}
            >
              <div className="space-y-4">
                <div>
                  <p
                    className="text-muted-foreground mb-3 text-[10px] tracking-[0.1em] uppercase"
                    style={{
                      fontFamily: "var(--font-data, monospace)",
                    }}
                  >
                    Priority
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {PROJECT_PRIORITIES.map((priority) => {
                      const isSelected = filters.priority.includes(priority);
                      const color =
                        PRIORITY_COLORS[priority] ?? "var(--foreground)";
                      return (
                        <button
                          key={priority}
                          type="button"
                          onClick={() => handlePriorityToggle(priority)}
                          className={cn(
                            "rounded-lg border px-3 py-1.5 text-[11px] tracking-[0.08em] uppercase transition-all duration-200",
                            isSelected
                              ? ""
                              : "text-muted-foreground border-black/10 bg-black/5 dark:border-white/[0.08] dark:bg-white/[0.04]",
                          )}
                          style={{
                            fontFamily: "var(--font-data, monospace)",
                            ...(isSelected && {
                              background: `color-mix(in srgb, ${color} 12.55%, transparent)`,
                              borderColor: `color-mix(in srgb, ${color} 31.37%, transparent)`,
                              color: color,
                              fontWeight: 600,
                            }),
                          }}
                        >
                          {PRIORITY_LABELS[priority]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {activeFilterCount > 0 && (
                  <div className="flex items-center justify-between border-t border-black/10 pt-3 dark:border-white/[0.06]">
                    <span
                      className="text-muted-foreground text-[10px] tracking-[0.08em] uppercase"
                      style={{
                        fontFamily: "var(--font-data, monospace)",
                      }}
                    >
                      {activeFilterCount} filter
                      {activeFilterCount > 1 ? "s" : ""} active
                    </span>
                    <button
                      type="button"
                      onClick={clearFilters}
                      className="text-[11px] tracking-[0.08em] uppercase transition-colors"
                      style={{
                        color: "var(--destructive)",
                        fontFamily: "var(--font-data, monospace)",
                      }}
                      onMouseEnter={(e) =>
                        (e.currentTarget.style.opacity = "0.7")
                      }
                      onMouseLeave={(e) =>
                        (e.currentTarget.style.opacity = "1")
                      }
                    >
                      Clear all
                    </button>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
