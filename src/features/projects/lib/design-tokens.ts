/**
 * Projects Design Tokens — JS-accessible constants
 *
 * These map 1:1 with the CSS custom properties defined in globals.css
 * under the `--pd-*` namespace. Use these in components that need
 * dynamic inline styles (e.g., status-colored progress bars, gradients).
 *
 * For static styling, prefer Tailwind classes or CSS variables directly.
 */

/* ── Primary accent ──────────────────────────────────────────── */
export const ACCENT = "var(--primary)" as const;
export const ACCENT_HOVER = "var(--primary)" as const;
export const ACCENT_LIGHT = "var(--primary)" as const;
export const ACCENT_SUBTLE =
  "color-mix(in srgb, var(--primary) 10%, transparent)" as const;
export const ACCENT_BORDER =
  "color-mix(in srgb, var(--primary) 25%, transparent)" as const;

/* ── Semantic colors ─────────────────────────────────────────── */
export const TEAL = "var(--success)" as const;
export const SUCCESS = "var(--success)" as const;
export const WARNING = "var(--warning)" as const;
export const DANGER = "var(--destructive)" as const;

/* ── Status config — maps project status → visual properties ── */
export type ProjectStatus =
  | "not_started"
  | "in_progress"
  | "review"
  | "completed"
  | "on_hold"
  | "archived";

export const STATUS_COLORS: Record<
  ProjectStatus,
  { color: string; bg: string; label: string }
> = {
  not_started: {
    color: "var(--muted-foreground)",
    bg: "color-mix(in srgb, var(--muted-foreground) 10%, transparent)",
    label: "Not Started",
  },
  in_progress: {
    color: ACCENT,
    bg: "color-mix(in srgb, var(--primary) 10%, transparent)",
    label: "In Progress",
  },
  review: {
    color: WARNING,
    bg: "color-mix(in srgb, var(--warning) 10%, transparent)",
    label: "In Review",
  },
  completed: {
    color: SUCCESS,
    bg: "color-mix(in srgb, var(--success) 10%, transparent)",
    label: "Completed",
  },
  on_hold: {
    color: WARNING,
    bg: "color-mix(in srgb, var(--warning) 10%, transparent)",
    label: "On Hold",
  },
  archived: {
    color: "var(--muted-foreground)",
    bg: "color-mix(in srgb, var(--muted-foreground) 10%, transparent)",
    label: "Archived",
  },
} as const;

/* ── Priority config ─────────────────────────────────────────── */
export type ProjectPriority = "low" | "medium" | "high" | "urgent";

export const PRIORITY_COLORS: Record<
  ProjectPriority,
  { color: string; bg: string; label: string }
> = {
  low: {
    color: SUCCESS,
    bg: "color-mix(in srgb, var(--success) 10%, transparent)",
    label: "Low",
  },
  medium: {
    color: WARNING,
    bg: "color-mix(in srgb, var(--warning) 10%, transparent)",
    label: "Medium",
  },
  high: {
    color: DANGER,
    bg: "color-mix(in srgb, var(--destructive) 10%, transparent)",
    label: "High",
  },
  urgent: {
    color: DANGER,
    bg: "color-mix(in srgb, var(--destructive) 10%, transparent)",
    label: "Urgent",
  },
} as const;

/* ── Helpers ─────────────────────────────────────────────────── */

/** Returns the accent color for a given status, with overdue override */
export function getStatusAccent(status: string, isOverdue = false): string {
  if (isOverdue) return DANGER;
  return (
    STATUS_COLORS[status as ProjectStatus]?.color ?? "var(--muted-foreground)"
  );
}

/** Returns a deterministic gradient for a client name (for avatars) */
export function getClientGradient(name: string): string {
  const pairs = [
    [ACCENT, "var(--primary)"],
    [TEAL, "var(--success)"],
    [WARNING, "var(--destructive)"],
    [SUCCESS, "var(--success)"],
    [DANGER, "var(--destructive)"],
    ["var(--primary)", "var(--primary)"],
  ] as const;
  const idx = (name?.charCodeAt(0) ?? 0) % pairs.length;
  return `linear-gradient(135deg, ${pairs[idx]![0]}, ${pairs[idx]![1]})`;
}

/** Formats a budget number as compact currency */
export function formatBudgetShort(
  raw: string | number | null | undefined,
): string {
  if (raw == null) return "";
  const num =
    typeof raw === "number"
      ? raw
      : parseFloat(String(raw).replace(/[$,]/g, ""));
  if (isNaN(num)) return String(raw);
  if (num >= 1_000_000) return `$${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `$${Math.round(num / 1_000)}K`;
  return `$${num}`;
}
