"use client";

import { cn } from "@/lib/utils";
import { formatRelative } from "../../utils/formatters";

const STATUS_COLOR: Record<string, { text: string; bg: string }> = {
  not_started: { text: "text-muted-foreground", bg: "bg-muted" },
  in_progress: { text: "text-info", bg: "bg-muted" },
  review: { text: "text-warning", bg: "bg-warning-soft" },
  completed: { text: "text-success", bg: "bg-success-soft" },
  on_hold: { text: "text-info", bg: "bg-muted" },
  archived: { text: "text-muted-foreground", bg: "bg-muted" },
};

type Project = {
  id: string;
  name: string;
  status: string;
  updatedAt: Date | null;
};

type ProjectsTabProps = {
  clientId: string;
  query: { data?: Project[] | null; isLoading?: boolean };
};

export function ProjectsTab({ query }: ProjectsTabProps) {
  const projects = query.data ?? [];

  if (query.isLoading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="bg-muted h-16 animate-pulse rounded-(--radius-panel)"
          />
        ))}
      </div>
    );
  }

  if (projects.length === 0) {
    return (
      <div className="border-border bg-card flex flex-col items-center justify-center rounded-(--radius-panel) border py-16 shadow-(--shadow-panel)">
        <p className="text-muted-foreground text-sm font-medium">
          No projects yet
        </p>
      </div>
    );
  }

  return (
    <div className="border-border bg-card overflow-x-auto rounded-(--radius-panel) border shadow-(--shadow-panel)">
      <table className="w-full">
        <thead>
          <tr className="border-border bg-muted/40 border-b">
            <th className="text-muted-foreground px-5 py-3 text-left text-xs font-medium">
              Project
            </th>
            <th className="text-muted-foreground px-5 py-3 text-left text-xs font-medium">
              Status
            </th>
            <th className="text-muted-foreground px-5 py-3 text-left text-xs font-medium">
              Updated
            </th>
          </tr>
        </thead>
        <tbody>
          {projects.map((p) => {
            const s = STATUS_COLOR[p.status] ?? {
              text: "text-muted-foreground",
              bg: "bg-muted",
            };
            const updatedStr = p.updatedAt
              ? p.updatedAt instanceof Date
                ? p.updatedAt.toISOString()
                : p.updatedAt
              : null;
            return (
              <tr
                key={p.id}
                className="border-border transition-control hover:bg-muted/50 border-b last:border-b-0"
              >
                <td className="text-foreground px-5 py-3 text-sm font-medium">
                  {p.name}
                </td>
                <td className="px-5 py-3">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap capitalize",
                      s.text,
                      s.bg,
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className="size-1.5 shrink-0 rounded-full bg-current"
                    />
                    {p.status.replace(/_/g, " ")}
                  </span>
                </td>
                <td className="text-muted-foreground px-5 py-3 text-xs tabular-nums">
                  {formatRelative(updatedStr)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
