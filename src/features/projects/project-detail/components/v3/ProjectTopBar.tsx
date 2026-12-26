"use client";

import { useMemo, useState, useRef, useEffect, type ReactNode } from "react";
import Link from "next/link";
import type { ProjectEditForm } from "../../lib/project-edit-form";
import {
  ChevronLeft,
  Pencil,
  Plus,
  MoreHorizontal,
  Archive,
  Trash2,
  Clock,
  FileDown,
  Loader2,
} from "lucide-react";
import { differenceInDays } from "date-fns";
import type { Project } from "../../types";
import { formatStatus } from "../../../utils/formatters";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import type { UpdateProjectInput } from "@/features/projects/schemas";

/* ── Status helpers ───────────────────────────────────────── */
function statusAccent(s: string): string {
  switch (s) {
    case "in_progress":
      return "var(--primary)";
    case "review":
      return "var(--warning)";
    case "completed":
      return "var(--success)";
    case "on_hold":
      return "var(--warning)";
    default:
      return "var(--muted-foreground)";
  }
}

/* ── More Menu ─────────────────────────────────────────────── */
function MoreMenu({
  open,
  archived,
  onClose,
  onArchive,
  onDelete,
  onGenerateReport,
}: {
  open: boolean;
  archived: boolean;
  onClose: () => void;
  onArchive?: () => void;
  onDelete?: () => void;
  onGenerateReport?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open, onClose]);

  if (!open) return null;

  const menuItems = [
    ...(onGenerateReport
      ? [
          {
            icon: FileDown,
            label: "Generate Report",
            onClick: () => {
              onGenerateReport();
              onClose();
            },
            danger: false,
          },
        ]
      : []),
    ...(onArchive
      ? [
          {
            icon: Archive,
            label: archived ? "Restore project" : "Archive project",
            onClick: () => {
              onArchive();
              onClose();
            },
            danger: false,
          },
        ]
      : []),
    ...(onDelete
      ? [
          {
            icon: Trash2,
            label: "Delete project",
            onClick: () => {
              onDelete();
              onClose();
            },
            danger: true,
          },
        ]
      : []),
  ];

  return (
    <div
      ref={ref}
      className="absolute top-full right-0 z-50 mt-2 w-52 overflow-hidden py-1.5"
      style={{
        background: "color-mix(in srgb, var(--card) 96%, transparent)",
        border: "1px solid color-mix(in srgb, var(--card) 9%, transparent)",
        borderRadius: 14,
        boxShadow:
          "0 24px 64px rgba(0,0,0,0.7), 0 0 0 1px color-mix(in srgb, var(--card) 4%, transparent)",
        backdropFilter: "blur(20px)",
      }}
    >
      {menuItems.map((item, i) => {
        const Icon = item.icon;
        const hasDivider = i > 0 && item.danger && !menuItems[i - 1]?.danger;
        return (
          <div key={item.label}>
            {hasDivider && <div className="mx-3 my-1.5 h-px bg-white/5" />}
            <button
              onClick={item.onClick}
              className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left font-mono text-[13px] transition-colors duration-150 hover:bg-white/5"
              style={{
                color: item.danger
                  ? "var(--destructive)"
                  : "var(--muted-foreground)",
              }}
            >
              <Icon size={14} />
              {item.label}
            </button>
          </div>
        );
      })}
    </div>
  );
}

/* ── Main Component ────────────────────────────────────────── */
interface ProjectTopBarProps {
  project: Project;
  onEdit?: () => void;
  onAddMilestone?: () => void;
  onArchive?: () => void;
  onDelete?: () => void;
  onGenerateReport?: () => void;
  presenceSlot?: ReactNode;
  // ── Inline edit props ──────────────────────────────────────
  isEditing?: boolean;
  isUpdating?: boolean;
  editForm?: ProjectEditForm;
  onSave?: React.FormEventHandler<HTMLFormElement>;
  onCancelEdit?: () => void;
  statusOptions?: readonly string[];
  statusLabels?: Record<string, string>;
  priorityOptions?: readonly string[];
  priorityLabels?: Record<string, string>;
}

export function ProjectTopBar({
  project,
  onEdit,
  onAddMilestone,
  onArchive,
  onDelete,
  onGenerateReport,
  presenceSlot,
  isEditing = false,
  isUpdating = false,
  editForm,
  onSave,
  onCancelEdit,
  statusOptions = [],
  statusLabels = {},
  priorityOptions = [],
  priorityLabels = {},
}: ProjectTopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  const clientName = useMemo(
    () =>
      project.client?.company_name ||
      project.client?.contact_name ||
      "No client",
    [project.client],
  );

  const daysOverdue = useMemo(() => {
    if (!project.deadline) return null;
    const diff = differenceInDays(new Date(), new Date(project.deadline));
    return diff > 0 ? diff : null;
  }, [project.deadline]);

  const accent = statusAccent(project.status);

  return (
    <div className="w-full border-b border-black/5 bg-transparent px-8 pt-6 pb-4 dark:border-white/5">
      {/* Breadcrumb */}
      <div className="mb-3 flex items-center gap-1.5">
        <Link
          href="/projects"
          className="text-muted-foreground hover:text-foreground flex items-center gap-1 rounded-lg px-2 py-1 font-mono text-[11px] tracking-[0.06em] uppercase transition-all duration-200 hover:bg-black/5 dark:hover:bg-white/5"
        >
          <ChevronLeft className="h-3 w-3" />
          Projects
        </Link>
        <span className="text-muted-foreground text-[10px]">›</span>
        <span className="text-muted-foreground font-mono text-[11px] tracking-[0.06em] uppercase">
          {project.name}
        </span>
      </div>

      {/* Title row */}
      <div className="flex items-start justify-between gap-4">
        {/* Left: title + badges (or inline edit form) */}
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          {isEditing && editForm ? (
            <form onSubmit={onSave} className="flex flex-col gap-3">
              {/* Name */}
              <Input
                {...editForm.register("name")}
                autoFocus
                placeholder="Project name"
                className="h-10 text-lg font-semibold"
              />
              {editForm.formState.errors.name && (
                <p className="text-xs text-red-400">
                  {editForm.formState.errors.name.message}
                </p>
              )}

              {/* Description */}
              <Textarea
                {...editForm.register("description")}
                placeholder="Description (optional)"
                rows={2}
                className="resize-none text-sm"
              />

              {/* Status + Priority row */}
              <div className="flex gap-2">
                <Select
                  value={editForm.watch("status") ?? ""}
                  onValueChange={(val) =>
                    editForm.setValue(
                      "status",
                      val as UpdateProjectInput["status"],
                      { shouldDirty: true },
                    )
                  }
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue placeholder="Status" />
                  </SelectTrigger>
                  <SelectContent>
                    {statusOptions.map((s) => (
                      <SelectItem key={s} value={s}>
                        {statusLabels[s] ?? s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select
                  value={editForm.watch("priority") ?? ""}
                  onValueChange={(val) =>
                    editForm.setValue(
                      "priority",
                      val as UpdateProjectInput["priority"],
                      { shouldDirty: true },
                    )
                  }
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue placeholder="Priority" />
                  </SelectTrigger>
                  <SelectContent>
                    {priorityOptions.map((p) => (
                      <SelectItem key={p} value={p}>
                        {priorityLabels[p] ?? p}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                {/* Budget */}
                <Input
                  {...editForm.register("budget", {
                    setValueAs: (value: string | null) =>
                      value === "" || value === null ? null : Number(value),
                  })}
                  type="number"
                  min={0}
                  placeholder="Budget"
                  className="h-8 w-32 text-xs"
                />
              </div>

              {/* Actions */}
              <div className="flex items-center gap-2">
                <Button type="submit" size="sm" disabled={isUpdating}>
                  {isUpdating && (
                    <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                  )}
                  Save
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={isUpdating}
                  onClick={onCancelEdit}
                >
                  Cancel
                </Button>
              </div>
            </form>
          ) : (
            <>
              <h1 className="text-foreground text-2xl font-semibold tracking-tight">
                {project.name}
              </h1>

              {/* Badge row */}
              <div className="flex flex-wrap items-center gap-2">
                {/* Status pill */}
                <span className="flex items-center gap-1.5 rounded-full border border-black/5 bg-gray-50 px-2.5 py-1 text-[11px] font-semibold text-gray-700 dark:border-white/10 dark:bg-white/5 dark:text-gray-300">
                  <span
                    className="inline-block h-1.5 w-1.5 rounded-full shadow-sm"
                    style={{ background: accent }}
                  />
                  {formatStatus(project.status)}
                </span>

                {/* Priority pill */}
                <span className="flex items-center gap-1.5 rounded-full border border-black/5 bg-gray-50 px-2.5 py-1 text-[11px] font-semibold text-gray-700 dark:border-white/10 dark:bg-white/5 dark:text-gray-300">
                  <span
                    className="inline-block h-1.5 w-1.5 rounded-full shadow-sm"
                    style={{
                      background:
                        project.priority === "urgent" ||
                        project.priority === "high"
                          ? "var(--destructive)"
                          : project.priority === "medium"
                            ? "var(--warning)"
                            : "var(--success)",
                    }}
                  />
                  {project.priority.charAt(0).toUpperCase() +
                    project.priority.slice(1)}
                </span>

                {/* Client pill */}
                <span className="flex items-center gap-1.5 rounded-full border border-black/5 bg-gray-50 px-2.5 py-1 text-[11px] font-semibold text-gray-700 dark:border-white/10 dark:bg-white/5 dark:text-gray-300">
                  {clientName}
                </span>

                {/* Overdue badge */}
                {daysOverdue && (
                  <span className="border-destructive/20 bg-destructive/10 text-destructive flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold">
                    <Clock size={12} />
                    {daysOverdue}d overdue
                  </span>
                )}
              </div>
            </>
          )}
        </div>

        {/* Center: presence */}
        {presenceSlot && (
          <div className="flex shrink-0 items-center">{presenceSlot}</div>
        )}

        {/* Right: actions — hide Edit button while in edit mode */}
        <div className="relative flex shrink-0 items-center gap-2">
          {/* Edit button — hidden while editing */}
          {onEdit && !isEditing && (
            <button
              onClick={onEdit}
              className="text-muted-foreground flex items-center gap-1.5 rounded-lg border border-black/10 px-3 py-2 text-[12px] font-medium transition-colors hover:bg-gray-100 dark:border-white/10 dark:text-gray-300 dark:hover:bg-white/5"
            >
              <Pencil size={13} />
              Edit
            </button>
          )}

          {/* Add Milestone CTA */}
          {onAddMilestone && (
            <button
              onClick={onAddMilestone}
              className="bg-primary text-primary-foreground hover:bg-primary/90 flex items-center gap-1.5 rounded-lg px-3 py-2 text-[12px] font-medium transition-colors"
            >
              <Plus size={14} />
              Add milestone
            </button>
          )}

          {/* Kebab */}
          {(onArchive || onDelete || onGenerateReport) && (
            <button
              aria-label="Project actions"
              onClick={() => setMenuOpen(!menuOpen)}
              className="text-muted-foreground hover:text-foreground flex h-8 w-8 items-center justify-center rounded-lg border border-black/10 transition-colors hover:bg-gray-100 dark:border-white/10 dark:hover:bg-white/10"
            >
              <MoreHorizontal size={16} />
            </button>
          )}

          <MoreMenu
            open={menuOpen}
            archived={project.status === "archived"}
            onClose={() => setMenuOpen(false)}
            onArchive={onArchive}
            onDelete={onDelete}
            onGenerateReport={onGenerateReport}
          />
        </div>
      </div>
    </div>
  );
}
