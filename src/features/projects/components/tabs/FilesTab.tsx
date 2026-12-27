"use client";
// src/features/projects/components/tabs/FilesTab.tsx
// Files grid with approval status badges and version counts.
// Uses trpc.files.list (existing filesRouter).

import { useMemo } from "react";
import { motion } from "motion/react";
import {
  FileText,
  CheckCircle,
  AlertCircle,
  Clock,
  Loader2,
} from "lucide-react";
import { trpc } from "@/trpc/client";
import { cn } from "@/lib/utils";
import type { OrgRole } from "../types";

const APPROVAL_CONFIG = {
  approved: {
    label: "Approved",
    icon: <CheckCircle size={12} className="text-success" />,
    badge: "bg-success-soft text-success border-success/20",
  },
  pending_review: {
    label: "Pending",
    icon: <Clock size={12} className="text-warning" />,
    badge: "bg-warning-soft text-warning border-warning/20",
  },
  changes_requested: {
    label: "Changes requested",
    icon: <AlertCircle size={12} className="text-danger" />,
    badge: "bg-danger-soft text-danger border-danger/20",
  },
} as const;

const MIME_PREVIEW_SURFACE: Record<string, string> = {
  "image/": "bg-accent-blue-soft",
  "video/": "bg-danger-soft",
  "application/pdf": "bg-warning-soft",
  "application/zip": "bg-muted",
};

function getPreviewSurface(type: string): string {
  for (const [prefix, surface] of Object.entries(MIME_PREVIEW_SURFACE)) {
    if (type.startsWith(prefix)) return surface;
  }
  return "bg-muted";
}

interface FilesTabProps {
  projectId: string;
  role: OrgRole;
}

export function FilesTab({ projectId }: FilesTabProps) {
  const { data, isLoading } = trpc.files.list.useQuery(
    { projectId },
    { staleTime: Infinity, gcTime: 10 * 60 * 1000 },
  );

  const assets = useMemo(() => data?.items ?? [], [data?.items]);

  const stats = useMemo(
    () => ({
      total: assets.length,
      approved: assets.filter((a) => a.approvalStatus === "approved").length,
      pending: assets.filter((a) => a.approvalStatus === "pending_review")
        .length,
      changesRequested: assets.filter(
        (a) => a.approvalStatus === "changes_requested",
      ).length,
    }),
    [assets],
  );

  if (isLoading) {
    return (
      <div className="text-muted-foreground flex items-center justify-center py-24">
        <Loader2 size={18} className="animate-spin" />
      </div>
    );
  }

  if (assets.length === 0) {
    return (
      <div className="text-muted-foreground flex flex-col items-center justify-center gap-3 py-24">
        <FileText size={32} className="opacity-30" />
        <p className="text-sm">No files uploaded yet.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Stats row */}
      <div className="text-muted-foreground flex items-center gap-4 text-xs tabular-nums">
        <span>{stats.total} files</span>
        <span className="text-success">{stats.approved} approved</span>
        {stats.pending > 0 && (
          <span className="text-warning">{stats.pending} pending</span>
        )}
        {stats.changesRequested > 0 && (
          <span className="text-danger">
            {stats.changesRequested} need changes
          </span>
        )}
      </div>

      {/* Grid */}
      <div
        className="grid gap-3"
        style={{ gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))" }}
        role="list"
      >
        {assets.map((asset, i) => {
          const approval = APPROVAL_CONFIG[asset.approvalStatus];
          const surface = getPreviewSurface(asset.type);
          const versionCount = asset.versions?.length ?? 1;

          return (
            <motion.div
              key={asset.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.04, duration: 0.2 }}
              className="group border-border bg-card transition-control hover:border-border-strong focus-visible:ring-ring/70 focus-visible:ring-offset-background flex cursor-pointer flex-col overflow-hidden rounded-xl border shadow-(--shadow-panel) hover:shadow-(--shadow-lift) focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
              role="listitem"
              tabIndex={0}
              aria-label={`File: ${asset.name}, status: ${asset.approvalStatus}`}
            >
              {/* Preview area */}
              <div
                className={cn("flex h-28 items-center justify-center", surface)}
              >
                <FileText size={28} className="text-muted-foreground/60" />
              </div>

              {/* Info */}
              <div className="flex flex-col gap-1.5 px-3 py-2.5">
                <p className="text-foreground truncate text-sm font-medium">
                  {asset.name}
                </p>
                <p className="text-muted-foreground text-xs tabular-nums">
                  {versionCount} version{versionCount !== 1 ? "s" : ""} ·{" "}
                  {asset.type.split("/")[0]}
                </p>

                {/* Approval badge */}
                <div
                  className={cn(
                    "mt-1 inline-flex w-fit items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium",
                    approval.badge,
                  )}
                >
                  {approval.icon}
                  {approval.label}
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
