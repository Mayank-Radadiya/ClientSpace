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
import { StatusBadge } from "../../../components/project-card/StatusBadge";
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
            label: "Generate report",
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
      className="bg-popover absolute top-full right-0 z-50 mt-2 w-52 rounded-lg border p-1 shadow-(--shadow-popover)"
    >
      {menuItems.map((item, i) => {
        const Icon = item.icon;
        const hasDivider = i > 0 && item.danger && !menuItems[i - 1]?.danger;
        return (
          <div key={item.label}>
            {hasDivider && <div className="bg-border mx-2 my-1 h-px" />}
            <button
              type="button"
              onClick={item.onClick}
              className="hover:bg-muted focus-visible:ring-ring/70 focus-visible:ring-offset-background flex w-full cursor-pointer items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm duration-(--duration-fast) focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none motion-safe:transition-colors pointer-coarse:min-h-11"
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
  shareAction?: ReactNode;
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
  shareAction,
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

  return (
    <div className="w-full px-4 pt-4 pb-3 sm:px-6">
      {/* Breadcrumb */}
      <div className="mb-2 flex min-w-0 items-center gap-1.5">
        <Link
          href="/projects"
          className="hover:bg-muted focus-visible:ring-ring/70 focus-visible:ring-offset-background flex min-h-8 items-center gap-1 rounded-md px-1 text-sm text-(--link) duration-(--duration-fast) focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none motion-safe:transition-colors pointer-coarse:min-h-11"
        >
          <ChevronLeft className="h-3 w-3" />
          Projects
        </Link>
        <span className="text-muted-foreground text-xs" aria-hidden="true">
          ›
        </span>
        <span className="text-muted-foreground min-w-0 truncate text-sm">
          {project.name}
        </span>
      </div>

      {/* Title row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        {/* Left: title + badges (or inline edit form) */}
        <div className="flex min-w-0 flex-[1_1_16rem] flex-col gap-2">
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
                <p className="text-destructive text-xs">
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
              <div className="flex flex-wrap gap-2">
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
              <h1 className="text-foreground text-2xl font-semibold tracking-tight wrap-anywhere">
                {project.name}
              </h1>

              {/* Badge row */}
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={project.status} />

                {/* Priority pill */}
                <span className="bg-muted text-muted-foreground inline-flex min-w-0 items-center gap-1.5 rounded-full px-2 py-1 text-xs leading-none font-medium">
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
                <span className="bg-muted text-muted-foreground inline-flex min-w-0 items-center gap-1.5 rounded-full px-2 py-1 text-xs leading-none font-medium">
                  <span className="truncate" title={clientName}>
                    {clientName}
                  </span>
                </span>

                {/* Overdue badge */}
                {daysOverdue && (
                  <span className="text-destructive inline-flex items-center gap-1 rounded-full bg-(--danger-soft) px-2 py-1 text-xs font-medium whitespace-nowrap tabular-nums">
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
        <div className="relative flex max-w-full flex-wrap items-center gap-2 pointer-coarse:[&_button]:min-h-11">
          {/* Edit button — hidden while editing */}
          {onEdit && !isEditing && (
            <button
              type="button"
              onClick={onEdit}
              className="text-foreground hover:bg-muted transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-(--control) px-3 text-sm font-medium shadow-(--shadow-control) focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none pointer-coarse:min-h-11"
            >
              <Pencil size={13} />
              Edit
            </button>
          )}

          {/* Add Milestone CTA */}
          {onAddMilestone && (
            <button
              type="button"
              onClick={onAddMilestone}
              className="bg-primary text-primary-foreground hover:bg-primary-hover transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-sm font-medium shadow-(--shadow-primary) focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none pointer-coarse:min-h-11"
            >
              <Plus size={14} />
              Add milestone
            </button>
          )}

          {shareAction}

          {/* Kebab */}
          {(onArchive || onDelete || onGenerateReport) && (
            <button
              type="button"
              aria-label="Project actions"
              onClick={() => setMenuOpen(!menuOpen)}
              className="text-muted-foreground hover:text-foreground hover:bg-muted transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background flex size-9 cursor-pointer items-center justify-center rounded-lg border border-(--control) shadow-(--shadow-control) focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none pointer-coarse:size-11"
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
