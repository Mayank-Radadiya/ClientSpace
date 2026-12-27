"use client";

import { useMemo } from "react";
import { Plus, User2, Tag, FileText, Archive, Trash2 } from "lucide-react";
import type { Project, ProjectMember, OrgRole } from "../../types";
import { TeamNotes } from "./TeamNotes";

function InfoRow({
  icon: Icon,
  label,
  children,
  isLast = false,
}: {
  icon: React.ComponentType<{ size: number }>;
  label: string;
  children: React.ReactNode;
  isLast?: boolean;
}) {
  return (
    <div
      className="flex items-center gap-2.5"
      style={{
        minHeight: 36,
        borderBottom: isLast ? "none" : "1px solid var(--pd-divider)",
        padding: "8px 0",
      }}
    >
      <span className="shrink-0" style={{ color: "var(--pd-text-muted)" }}>
        <Icon size={16} />
      </span>
      <span
        className="flex-1"
        style={{
          fontSize: 12,
          color: "var(--pd-text-muted)",
        }}
      >
        {label}
      </span>
      <div
        className="text-right"
        style={{
          fontSize: 12,
          color: "var(--pd-text-primary)",
        }}
      >
        {children}
      </div>
    </div>
  );
}

function ActionBtn({
  icon: Icon,
  label,
  variant = "neutral",
  onClick,
}: {
  icon: React.ComponentType<{ size: number }>;
  label: string;
  variant?: "blue" | "neutral" | "danger";
  onClick: () => void;
}) {
  const styles =
    variant === "danger"
      ? {
          color: "var(--pd-status-overdue)",
          bg: "var(--pd-status-overdue-bg)",
          border: "color-mix(in srgb, var(--destructive) 30%, transparent)",
        }
      : variant === "blue"
        ? {
            color: "var(--pd-accent)",
            bg: "var(--pd-accent-subtle)",
            border: "color-mix(in srgb, var(--primary) 30%, transparent)",
          }
        : {
            color: "var(--pd-text-secondary)",
            bg: "transparent",
            border: "transparent",
          };

  return (
    <button
      type="button"
      onClick={onClick}
      className="transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background flex w-full cursor-pointer items-center gap-2.5 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none motion-safe:active:scale-[0.98]"
      style={{
        color: styles.color,

        fontSize: 13,
        height: 36,
        borderRadius: 10,
        padding: "0 12px",
        background:
          variant === "blue" || variant === "danger"
            ? styles.bg
            : "transparent",
        border:
          variant === "blue" || variant === "danger"
            ? `1px solid ${styles.border}`
            : "1px solid transparent",
      }}
      onMouseEnter={(e) => {
        if (variant === "neutral") {
          e.currentTarget.style.background = "var(--pd-accent-subtle)";
          e.currentTarget.style.color = "var(--pd-text-primary)";
        } else {
          e.currentTarget.style.opacity = "0.85";
        }
      }}
      onMouseLeave={(e) => {
        if (variant === "neutral") {
          e.currentTarget.style.background = "transparent";
          e.currentTarget.style.color = styles.color;
        } else {
          e.currentTarget.style.opacity = "1";
        }
      }}
    >
      <Icon size={14} />
      {label}
    </button>
  );
}

interface ProjectRightPanelProps {
  project: Project;
  members: ProjectMember[];
  role: OrgRole;
  onCreateInvoice?: () => void;
  onArchive?: () => void;
  onDelete?: () => void;
  onEdit?: () => void;
  onAddMember?: () => void;
}

export function ProjectRightPanel({
  project,
  role,
  onCreateInvoice,
  onArchive,
  onDelete,
  onEdit,
  members,
  onAddMember,
}: ProjectRightPanelProps) {
  const clientName = useMemo(
    () =>
      project.client?.company_name ||
      project.client?.contact_name ||
      "Unassigned",
    [project.client],
  );

  return (
    <aside className="pd-scroll w-full min-w-0 xl:sticky xl:top-6 xl:max-h-[calc(100vh-64px)] xl:w-72 xl:shrink-0 xl:self-start xl:overflow-y-auto">
      <div className="flex flex-col gap-4">
        {/* ── Card 1: Project info ─────────────────────────── */}
        <div className="bg-card rounded-(--radius-panel) border p-4 shadow-(--shadow-panel)">
          <div className="flex items-center justify-between pb-3">
            <span className="text-muted-foreground text-xs font-semibold">
              Project info
            </span>
            {onEdit && (
              <button
                type="button"
                onClick={onEdit}
                className="transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background cursor-pointer rounded-md px-1.5 py-0.5 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
                style={{
                  fontSize: 12,
                  color: "var(--pd-accent)",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.opacity = "0.7";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.opacity = "1";
                }}
              >
                Edit
              </button>
            )}
          </div>

          <InfoRow
            icon={User2}
            label="Client"
            isLast={!project.tags || project.tags.length === 0}
          >
            <span className="text-foreground flex items-center gap-1.5 font-medium">
              <span className="bg-primary text-primary-foreground flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-semibold">
                {clientName.charAt(0).toUpperCase()}
              </span>
              {clientName}
            </span>
          </InfoRow>

          {project.tags && project.tags.length > 0 && (
            <InfoRow icon={Tag} label="Tags" isLast>
              <div className="flex flex-wrap gap-1">
                {project.tags.map((tag) => (
                  <span
                    key={tag}
                    className="bg-muted text-muted-foreground rounded-md px-1.5 py-0.5 text-xs"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </InfoRow>
          )}
        </div>

        {/* ── Card 2: Quick actions ───────────────────────── */}
        {onCreateInvoice && (
          <div className="bg-card rounded-(--radius-panel) border p-4 shadow-(--shadow-panel)">
            <div className="pb-3">
              <span className="text-muted-foreground text-xs font-semibold">
                Quick actions
              </span>
            </div>

            <div className="flex flex-col gap-1">
              <ActionBtn
                icon={FileText}
                label="Create invoice"
                variant="neutral"
                onClick={onCreateInvoice}
              />
            </div>
          </div>
        )}

        {/* ── Card 3: TEAM ────────────────────────────────── */}
        {role !== "client" && (
          <div className="bg-card rounded-(--radius-panel) border p-4 shadow-(--shadow-panel)">
            <div className="flex items-center justify-between pb-4">
              <span className="text-muted-foreground text-xs font-semibold">
                Team
              </span>
              {onAddMember && (
                <button
                  type="button"
                  onClick={onAddMember}
                  className="transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
                  style={{
                    fontSize: 12,
                    color: "var(--pd-accent)",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.opacity = "0.7";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.opacity = "1";
                  }}
                  aria-label="Add team member"
                >
                  <Plus size={12} />
                  Add
                </button>
              )}
            </div>

            {members.length === 0 ? (
              <p
                style={{
                  fontSize: 12,
                  color: "var(--pd-text-muted)",
                }}
              >
                No members yet
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {members.map((member) => {
                  const name =
                    member.user?.name ?? member.user?.email ?? "Unknown";
                  const initials = name
                    .split(" ")
                    .map((w) => w[0])
                    .join("")
                    .toUpperCase()
                    .slice(0, 2);
                  const colors = [
                    "var(--primary)",
                    "var(--success)",
                    "var(--warning)",
                    "var(--destructive)",
                    "var(--primary)",
                  ];
                  const bg = colors[name.length % colors.length];
                  return (
                    <div
                      key={member.user_id}
                      className="flex items-center gap-2.5"
                    >
                      <div
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
                        style={{
                          background: bg,
                          color: "var(--primary-foreground)",

                          fontSize: 10,
                          fontWeight: 600,
                        }}
                        title={name}
                      >
                        {initials}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p
                          className="truncate"
                          style={{
                            fontSize: 12,
                            color: "var(--pd-text-primary)",
                          }}
                        >
                          {name}
                        </p>
                        {member.role && (
                          <p
                            style={{
                              fontSize: 10,
                              color: "var(--pd-text-muted)",
                              textTransform: "capitalize",
                            }}
                          >
                            {member.role}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ── Card 4: Team notes (internal only) ──────────── */}
        {role !== "client" && (
          <div className="bg-card rounded-(--radius-panel) border p-4 shadow-(--shadow-panel)">
            <div className="pb-3">
              <span className="text-muted-foreground text-xs font-semibold">
                Team notes
              </span>
            </div>
            <TeamNotes projectId={project.id} />
          </div>
        )}

        {/* ── Card 5: Project management ─────────────────────────── */}
        {onArchive && onDelete && (
          <div className="bg-card rounded-(--radius-panel) border p-4 shadow-(--shadow-panel)">
            <div className="pb-2">
              <span className="text-destructive text-xs font-semibold">
                Project management
              </span>
            </div>

            <div className="flex flex-col gap-1">
              <button
                type="button"
                onClick={onArchive}
                className="text-destructive focus-visible:ring-ring/70 focus-visible:ring-offset-background flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium duration-(--duration-fast) hover:bg-(--danger-soft) focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none motion-safe:transition-colors pointer-coarse:min-h-11"
              >
                <Archive size={14} />
                {project.status === "archived"
                  ? "Restore project"
                  : "Archive project"}
              </button>
              <button
                type="button"
                onClick={onDelete}
                className="text-destructive focus-visible:ring-ring/70 focus-visible:ring-offset-background flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium duration-(--duration-fast) hover:bg-(--danger-soft) focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none motion-safe:transition-colors pointer-coarse:min-h-11"
              >
                <Trash2 size={14} />
                Delete project
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
