"use client";

// src/features/dashboard/components/DashboardRiskBanner.tsx
// Individual risk card for a single project's AI health assessment.
// Displayed inside ProjectHealthSection on the agency dashboard.

import { useEffect, useState, useSyncExternalStore } from "react";
import {
  AlertTriangle,
  AlertCircle,
  AlertOctagon,
  X,
  Clock,
  MessageSquare,
  RotateCcw,
  RefreshCw,
} from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

// ─── Types ───────────────────────────────────────────────────────────────────

export interface DashboardRiskBannerProps {
  id: string;
  projectId: string;
  riskScore: "medium" | "high" | "critical";
  summary: string;
  projectName: string;
  clientName: string;
  overdueCount: number;
  unresolvedAnnotations: number;
  openChangeRequests: number;
  generatedAt: Date;
  onDismissalChange?: (id: string, dismissed: boolean) => void;
  onRefresh?: (projectId: string) => void;
  isRefreshing?: boolean;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function relativeTime(date: Date): string {
  const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

const DISMISS_EXPIRY_HOURS = 24;

function getDismissKey(id: string) {
  return `dismissed_health_${id}`;
}

function getDismissalExpiry(key: string): number | null {
  const expiration = localStorage.getItem(key);
  return expiration ? Number(expiration) : null;
}

function isDismissed(id: string): boolean {
  try {
    const expiry = getDismissalExpiry(getDismissKey(id));
    return expiry !== null && !(Date.now() > expiry);
  } catch {
    return false;
  }
}

function subscribeToNothing() {
  return () => {};
}

function dismiss(id: string) {
  try {
    const expiry = Date.now() + DISMISS_EXPIRY_HOURS * 60 * 60 * 1000;
    localStorage.setItem(getDismissKey(id), String(expiry));
  } catch {
    // localStorage may not be available
  }
}

// ─── Styling config ──────────────────────────────────────────────────────────

const riskConfig = {
  critical: { icon: AlertOctagon, label: "Critical", variant: "error" },
  high: { icon: AlertTriangle, label: "High risk", variant: "error" },
  medium: { icon: AlertCircle, label: "Medium risk", variant: "warning" },
} as const;

// ─── Component ───────────────────────────────────────────────────────────────

export function DashboardRiskBanner(props: DashboardRiskBannerProps) {
  // Match the server's hidden banner until the browser can read saved dismissals.
  const hydrated = useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );
  return hydrated ? <RiskBanner key={props.id} {...props} /> : null;
}

function RiskBanner({
  id,
  projectId,
  riskScore,
  summary,
  projectName,
  clientName,
  overdueCount,
  unresolvedAnnotations,
  openChangeRequests,
  generatedAt,
  onDismissalChange,
  onRefresh,
  isRefreshing,
}: DashboardRiskBannerProps) {
  const [dismissed, setDismissed] = useState(() => isDismissed(id));

  useEffect(() => {
    const key = getDismissKey(id);
    try {
      const expiry = getDismissalExpiry(key);
      if (expiry !== null && Date.now() > expiry) localStorage.removeItem(key);
    } catch {
      // localStorage may not be available
    }
  }, [id]);

  useEffect(() => {
    onDismissalChange?.(id, dismissed);
  }, [onDismissalChange, id, dismissed]);

  if (dismissed) return null;

  const config = riskConfig[riskScore];
  const Icon = config.icon;

  const handleDismiss = () => {
    dismiss(id);
    setDismissed(true);
  };

  return (
    <div
      className={cn(
        "bg-card text-card-foreground relative rounded-lg border p-3 pl-4 before:absolute before:inset-y-3 before:left-1 before:w-0.5 before:rounded-full",
        riskScore === "medium" ? "before:bg-warning" : "before:bg-danger",
      )}
      role="alert"
      aria-live="polite"
      id={`health-banner-${projectId}`}
    >
      {/* ── Top row: Badge + Project link + Dismiss ──────────────── */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 wrap-anywhere">
          {/* Risk badge */}
          <Badge variant={config.variant} dot={false}>
            <Icon size={12} />
            {config.label}
          </Badge>

          {/* Project link */}
          <Link
            href={`/projects/${projectId}`}
            className="w-full text-sm font-medium wrap-anywhere hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:items-center"
          >
            {projectName}
          </Link>

          <span className="text-muted-foreground text-xs">{clientName}</span>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={handleDismiss}
          className="text-muted-foreground shrink-0 pointer-coarse:size-11"
          aria-label="Dismiss health warning for 24 hours"
        >
          <X aria-hidden="true" size={14} />
        </Button>
      </div>

      {/* ── AI Summary ──────────────────────────────────────────── */}
      <p className="mt-2 text-sm leading-relaxed wrap-anywhere">{summary}</p>

      {/* ── Micro stats + Last updated ──────────────────────────── */}
      <div className="text-muted-foreground mt-3 flex flex-wrap items-center gap-4 text-xs">
        {overdueCount > 0 && (
          <span className="text-danger flex items-center gap-1">
            <Clock size={12} />
            {overdueCount} overdue
          </span>
        )}
        {unresolvedAnnotations > 0 && (
          <span className="flex items-center gap-1">
            <MessageSquare size={12} />
            {unresolvedAnnotations} unresolved
          </span>
        )}
        {openChangeRequests > 0 && (
          <span className="flex items-center gap-1">
            <RotateCcw size={12} />
            {openChangeRequests} changes requested
          </span>
        )}

        <time dateTime={generatedAt.toISOString()}>
          Updated {relativeTime(generatedAt)}
        </time>

        {onRefresh && (
          <button
            type="button"
            onClick={() => onRefresh(projectId)}
            disabled={isRefreshing}
            className="text-muted-foreground hover:bg-muted hover:text-foreground transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
            aria-label={`Refresh health analysis for ${projectName}`}
          >
            <RefreshCw
              size={12}
              className={isRefreshing ? "animate-spin" : ""}
              aria-hidden="true"
            />
            Refresh
          </button>
        )}
      </div>
    </div>
  );
}
