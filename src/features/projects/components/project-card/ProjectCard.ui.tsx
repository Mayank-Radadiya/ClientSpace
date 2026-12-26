"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Calendar,
  Eye,
  FileText,
  MoreHorizontal,
  Pencil,
  Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  STATUS_CONFIG,
  PRIORITY_CONFIG,
  type ProjectStatus,
} from "./ProjectCard.constants";
import type { getProjectCardViewModel } from "./ProjectCard.logic";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { StatusBadge } from "./StatusBadge";
import { useState } from "react";

type ProjectCardViewModel = ReturnType<typeof getProjectCardViewModel>;

type ProjectCardUIProps = {
  vm: ProjectCardViewModel;
  viewMode: "grid" | "list";
  canManage: boolean;
  canInvoice: boolean;
};

/* ─── Budget formatter ──────────────────────────────────────────────── */

function formatBudgetShort(raw: string | null | undefined): string {
  if (!raw) return "";
  const num = parseFloat(raw.replace(/[$,]/g, ""));
  if (isNaN(num)) return raw;
  if (num >= 1000) return `$${Math.round(num / 1000)}K`;
  return `$${num}`;
}

/* ─── Client initial gradient ───────────────────────────────────────── */

function getClientGradient(name: string): string {
  const colors = [
    ["var(--primary)", "var(--primary)"],
    ["var(--success)", "var(--success)"],
    ["var(--warning)", "var(--destructive)"],
    ["var(--success)", "var(--success)"],
    ["var(--destructive)", "var(--destructive)"],
    ["var(--primary)", "var(--primary)"],
  ];
  const idx = name.charCodeAt(0) % colors.length;
  return `linear-gradient(135deg, ${colors[idx]![0]}, ${colors[idx]![1]})`;
}

/* ─── Status accent color ───────────────────────────────────────────── */

function getStatusAccent(status: string, isOverdue: boolean): string {
  if (isOverdue) return "var(--destructive)";
  switch (status) {
    case "completed":
      return "var(--success)";
    case "in_progress":
      return "var(--primary)";
    case "review":
      return "var(--warning)";
    case "on_hold":
      return "var(--warning)";
    default:
      return "var(--muted-foreground)";
  }
}

function ProjectCardMenu({
  vm,
  canManage,
  canInvoice,
}: Pick<ProjectCardUIProps, "vm" | "canManage" | "canInvoice">) {
  const detail = `/projects/${vm.project.id}`;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Actions for ${vm.project.name}`}
        className="text-muted-foreground hover:bg-muted focus-visible:ring-ring relative z-20 flex size-7 shrink-0 items-center justify-center rounded-lg focus-visible:ring-2"
      >
        <MoreHorizontal className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {canManage && (
          <DropdownMenuItem asChild>
            <Link href={`${detail}?edit=1`}>
              <Pencil />
              Edit
            </Link>
          </DropdownMenuItem>
        )}
        {canInvoice && (
          <DropdownMenuItem asChild>
            <Link href={`/invoices/create?projectId=${vm.project.id}`}>
              <FileText />
              Invoice
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem asChild>
          <Link href={detail}>
            <Eye />
            View
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/* ─── Grid View ────────────────────────────────────────────────────── */

function GridProjectCard({
  vm,
  canManage,
  canInvoice,
}: Pick<ProjectCardUIProps, "vm" | "canManage" | "canInvoice">) {
  const router = useRouter();
  const progress = vm.progressValue;
  const priorityCfg = PRIORITY_CONFIG[vm.project.priority];
  const isOverdue = vm.project.isOverdue;
  const accentColor = getStatusAccent(vm.project.status, isOverdue);
  const [hovered, setHovered] = useState(false);

  const handleMouseEnter = () => {
    setHovered(true);
    if (typeof window !== "undefined" && window.innerWidth >= 1024) {
      router.prefetch(`/projects/${vm.project.id}`);
    }
  };

  return (
    <article
      onMouseEnter={handleMouseEnter}
      onMouseLeave={() => setHovered(false)}
      className={cn(
        "group block h-full rounded-2xl bg-white outline-hidden dark:bg-transparent",
        "focus-visible:ring-primary focus-visible:ring-2 focus-visible:ring-offset-2",
        "focus-visible:ring-offset-card",
      )}
    >
      <div
        className={cn(
          "relative flex h-full flex-col overflow-hidden rounded-2xl transition-all duration-300 ease-out",
          hovered
            ? "bg-black/[0.02] dark:bg-white/[0.06]"
            : "bg-white dark:bg-white/[0.03]",
          !hovered &&
            "border border-black/5 shadow-sm dark:border-white/[0.07] dark:shadow-none",
        )}
        style={{
          border: hovered
            ? `1px solid color-mix(in srgb, ${accentColor} 25.10%, transparent)`
            : undefined,
          boxShadow: hovered
            ? `0 0 0 1px color-mix(in srgb, ${accentColor} 8.24%, transparent), 0 20px 60px rgba(0,0,0,0.5), 0 8px 24px color-mix(in srgb, ${accentColor} 8.24%, transparent)`
            : undefined,
          transform: hovered ? "translateY(-6px)" : "translateY(0)",
        }}
      >
        {/* Top status accent bar */}
        <div
          className="h-[2px] w-full flex-shrink-0 transition-all duration-300"
          style={{
            background: `linear-gradient(90deg, transparent 0%, ${accentColor} 40%, ${accentColor} 60%, transparent 100%)`,
            opacity: hovered ? 1 : 0.6,
          }}
        />

        {/* Ambient glow orb */}
        <div
          className="pointer-events-none absolute -top-10 -right-10 h-32 w-32 rounded-full blur-3xl transition-opacity duration-500"
          style={{
            background: accentColor,
            opacity: hovered ? 0.12 : 0.05,
          }}
        />

        <div className="flex flex-1 flex-col p-5">
          {/* ── ROW 1: Client + Menu ─────────────────────────────── */}
          <div className="mb-4 flex items-center justify-between">
            <div className="flex min-w-0 items-center gap-2.5">
              {/* Client avatar — gradient initials */}
              <div
                className="text-primary-foreground flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10px] font-bold shadow-md"
                style={{ background: getClientGradient(vm.clientName) }}
              >
                {vm.clientInitials}
              </div>
              <span
                className="text-muted-foreground truncate text-[10px] tracking-[0.08em] uppercase"
                style={{
                  fontFamily: "var(--font-data, monospace)",
                }}
              >
                {vm.clientName}
              </span>
            </div>
            <ProjectCardMenu
              vm={vm}
              canManage={canManage}
              canInvoice={canInvoice}
            />
          </div>

          {/* ── ROW 2: Project Name + Status Pill ────────────────── */}
          <div className="mb-4 flex items-start justify-between gap-3">
            <h3 className="text-foreground min-w-0 flex-1 text-lg leading-tight font-semibold">
              <Link
                href={`/projects/${vm.project.id}`}
                className="focus-visible:outline-ring after:absolute after:inset-0 after:z-10 focus-visible:outline-2"
              >
                {vm.project.name}
              </Link>
            </h3>
            <StatusBadge
              status={vm.project.status}
              isOverdue={isOverdue}
              className="shrink-0"
            />
          </div>

          {/* ── ROW 3: Progress ──────────────────────────────────── */}
          {progress !== null && (
            <div className="mb-4">
              <div className="mb-1.5 flex items-center justify-between">
                <span
                  className="text-muted-foreground text-[10px] tracking-[0.08em] uppercase"
                  style={{
                    fontFamily: "var(--font-data, monospace)",
                  }}
                >
                  Progress
                </span>
                <span
                  className="text-[13px] font-bold tabular-nums"
                  style={{
                    color: accentColor,
                    fontFamily:
                      "var(--font-metrics, 'Barlow Condensed', sans-serif)",
                  }}
                >
                  {progress}%
                </span>
              </div>
              {/* Precision progress bar */}
              <div className="h-[3px] w-full overflow-hidden rounded-full bg-black/5 dark:bg-white/[0.07]">
                <div
                  className="h-full rounded-full transition-[width] duration-700 ease-out"
                  style={{
                    width: `${progress}%`,
                    background: `linear-gradient(90deg, color-mix(in srgb, ${accentColor} 50.20%, transparent), ${accentColor})`,
                    boxShadow: hovered
                      ? `0 0 6px color-mix(in srgb, ${accentColor} 50.20%, transparent)`
                      : "none",
                    transition: "width 700ms ease-out, box-shadow 300ms ease",
                  }}
                />
              </div>
            </div>
          )}

          {/* Spacer */}
          <div className="flex-1" />

          {/* ── ROW 4: Footer metadata ─────────────────────────── */}
          <div className="border-t border-black/10 pt-4 dark:border-white/[0.06]">
            <div className="grid grid-cols-3 gap-2">
              {/* Priority */}
              <div className="flex min-w-0 items-center gap-1.5">
                <span
                  className={cn(
                    "h-[5px] w-[5px] shrink-0 rounded-full",
                    vm.project.priority === "urgent" && "animate-pulse",
                  )}
                  style={{ backgroundColor: priorityCfg.hex ?? accentColor }}
                />
                <span
                  className="text-muted-foreground truncate text-[10px] tracking-[0.08em] uppercase"
                  style={{
                    fontFamily: "var(--font-data, monospace)",
                  }}
                >
                  {vm.priorityLabel}
                </span>
              </div>

              {/* Due Date */}
              <div className="flex min-w-0 items-center justify-center gap-1">
                <Calendar
                  className={cn(
                    "h-3 w-3 shrink-0",
                    isOverdue ? "text-destructive" : "text-muted-foreground",
                  )}
                />
                <span
                  className={cn(
                    "truncate text-[10px] tracking-[0.08em] uppercase",
                    isOverdue ? "text-destructive" : "text-muted-foreground",
                  )}
                  style={{
                    fontFamily: "var(--font-data, monospace)",
                  }}
                >
                  {isOverdue ? "Overdue" : vm.timelineLabel}
                </span>
              </div>

              {/* Budget */}
              <div className="flex min-w-0 items-center justify-end">
                {vm.budgetFormatted ? (
                  <span
                    className="text-foreground text-[13px] font-bold tabular-nums"
                    style={{
                      fontFamily:
                        "var(--font-metrics, 'Barlow Condensed', sans-serif)",
                    }}
                  >
                    {formatBudgetShort(vm.budgetFormatted)}
                  </span>
                ) : (
                  <span className="text-muted-foreground text-[10px]">—</span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}

/* ─── List View ────────────────────────────────────────────────────── */

function ListProjectCard({
  vm,
  canManage,
  canInvoice,
}: Pick<ProjectCardUIProps, "vm" | "canManage" | "canInvoice">) {
  const router = useRouter();
  const progress = vm.progressValue;
  const priorityCfg = PRIORITY_CONFIG[vm.project.priority];
  const isOverdue = vm.project.isOverdue;
  const accentColor = getStatusAccent(vm.project.status, isOverdue);
  const [hovered, setHovered] = useState(false);

  const handleMouseEnter = () => {
    setHovered(true);
    if (typeof window !== "undefined" && window.innerWidth >= 1024) {
      router.prefetch(`/projects/${vm.project.id}`);
    }
  };

  return (
    <article
      onMouseEnter={handleMouseEnter}
      onMouseLeave={() => setHovered(false)}
      className={cn(
        "group block rounded-xl bg-white outline-hidden dark:bg-transparent",
        "focus-visible:ring-primary focus-visible:ring-2 focus-visible:ring-offset-2",
        "focus-visible:ring-offset-card",
      )}
    >
      <div
        className={cn(
          "relative flex items-center gap-4 overflow-hidden rounded-xl px-5 py-3 transition-all duration-300 ease-out md:gap-6",
          hovered
            ? "bg-black/[0.02] dark:bg-white/[0.055]"
            : "bg-white dark:bg-white/[0.025]",
          !hovered &&
            "border border-black/5 shadow-sm dark:border-white/[0.07] dark:shadow-none",
        )}
        style={{
          border: hovered
            ? `1px solid color-mix(in srgb, ${accentColor} 20.78%, transparent)`
            : undefined,
          boxShadow: hovered
            ? `0 4px 24px rgba(0,0,0,0.4), 0 0 0 1px color-mix(in srgb, ${accentColor} 6.27%, transparent)`
            : undefined,
          transform: hovered ? "translateY(-2px)" : "translateY(0)",
        }}
      >
        {/* Left accent line */}
        <div
          className="absolute top-0 bottom-0 left-0 w-[3px] rounded-l-xl transition-opacity duration-300"
          style={{
            background: accentColor,
            opacity: hovered ? 1 : 0.4,
          }}
        />

        {/* Status dot */}
        <div
          className="ml-1 h-[6px] w-[6px] shrink-0 rounded-full"
          style={{ backgroundColor: accentColor }}
        />

        {/* Project name */}
        <div className="min-w-0 flex-1">
          <h3
            className="truncate text-[15px] font-medium transition-colors duration-200"
            style={{
              color: "var(--foreground)",
            }}
          >
            <Link
              href={`/projects/${vm.project.id}`}
              className="focus-visible:outline-ring after:absolute after:inset-0 after:z-10 focus-visible:outline-2"
            >
              {vm.project.name}
            </Link>
          </h3>
        </div>

        {/* Client */}
        <div className="hidden min-w-[120px] items-center gap-2 lg:flex">
          <div
            className="text-primary-foreground flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[8px] font-bold"
            style={{ background: getClientGradient(vm.clientName) }}
          >
            {vm.clientInitials}
          </div>
          <span
            className="text-muted-foreground truncate text-[10px] tracking-[0.08em] uppercase"
            style={{
              fontFamily: "var(--font-data, monospace)",
            }}
          >
            {vm.clientName}
          </span>
        </div>

        {/* Status badge */}
        <div className="hidden shrink-0 lg:block">
          <StatusBadge status={vm.project.status} isOverdue={isOverdue} />
        </div>

        {/* Priority */}
        <div className="hidden shrink-0 items-center gap-1.5 xl:flex">
          <span
            className="h-[5px] w-[5px] shrink-0 rounded-full"
            style={{ backgroundColor: priorityCfg.hex ?? accentColor }}
          />
          <span
            className="text-muted-foreground text-[10px] tracking-[0.08em] uppercase"
            style={{
              fontFamily: "var(--font-data, monospace)",
            }}
          >
            {vm.priorityLabel}
          </span>
        </div>

        {/* Deadline */}
        <div className="hidden min-w-[100px] shrink-0 xl:block">
          <span
            className={cn(
              "text-[10px] tracking-[0.08em] uppercase",
              isOverdue ? "text-destructive" : "text-muted-foreground",
            )}
            style={{
              fontFamily: "var(--font-data, monospace)",
            }}
          >
            {vm.timelineLabel}
          </span>
          {isOverdue && (
            <span
              className="text-destructive block text-[9px] tracking-[0.08em] uppercase"
              style={{ fontFamily: "var(--font-data, monospace)" }}
            >
              overdue
            </span>
          )}
        </div>

        {/* Budget */}
        {vm.budgetFormatted && (
          <div className="hidden min-w-[80px] shrink-0 text-right xl:block">
            <span
              className="text-foreground text-[14px] font-bold tabular-nums"
              style={{
                fontFamily:
                  "var(--font-metrics, 'Barlow Condensed', sans-serif)",
              }}
            >
              {formatBudgetShort(vm.budgetFormatted)}
            </span>
          </div>
        )}

        {/* Progress mini */}
        {progress !== null && (
          <div className="hidden min-w-[80px] shrink-0 items-center gap-2 xl:flex">
            <div className="h-[2px] w-[60px] overflow-hidden rounded-full bg-black/5 dark:bg-white/[0.07]">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${progress}%`,
                  background: `linear-gradient(90deg, color-mix(in srgb, ${accentColor} 37.65%, transparent), ${accentColor})`,
                }}
              />
            </div>
            <span
              className="text-muted-foreground text-[10px] tabular-nums"
              style={{
                fontFamily: "var(--font-data, monospace)",
              }}
            >
              {progress}%
            </span>
          </div>
        )}

        <ProjectCardMenu
          vm={vm}
          canManage={canManage}
          canInvoice={canInvoice}
        />
      </div>
    </article>
  );
}

/* ─── Export ─────────────────────────────────────────────────────────── */

export function ProjectCardUI({
  vm,
  viewMode,
  canManage,
  canInvoice,
}: ProjectCardUIProps) {
  if (viewMode === "list") {
    return (
      <ListProjectCard vm={vm} canManage={canManage} canInvoice={canInvoice} />
    );
  }

  return (
    <GridProjectCard vm={vm} canManage={canManage} canInvoice={canInvoice} />
  );
}
