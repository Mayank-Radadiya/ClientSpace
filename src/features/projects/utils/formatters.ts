// ── Status labels ─────────────────────────────────────────────
export const STATUS_LABELS: Record<string, string> = {
  not_started: "Not Started",
  in_progress: "In Progress",
  review: "Review",
  completed: "Completed",
  on_hold: "On Hold",
  archived: "Archived",
  cancelled: "Cancelled",
  draft: "Draft",
};

export function formatStatus(raw: string): string {
  return STATUS_LABELS[raw] ?? raw;
}

// ── Priority labels & colors ─────────────────────────────────
export interface PriorityStyle {
  label: string;
  bg: string;
  text: string;
  border: string;
}

export const PRIORITY_MAP: Record<string, PriorityStyle> = {
  urgent: {
    label: "Urgent",
    bg: "bg-danger-soft",
    text: "text-danger",
    border: "border-danger/25",
  },
  high: {
    label: "High",
    bg: "bg-danger-soft",
    text: "text-danger",
    border: "border-danger/25",
  },
  medium: {
    label: "Medium",
    bg: "bg-warning-soft",
    text: "text-warning",
    border: "border-warning/25",
  },
  low: {
    label: "Low",
    bg: "bg-muted",
    text: "text-muted-foreground",
    border: "border-border",
  },
};

export function getPriorityStyle(raw: string): PriorityStyle {
  return (
    PRIORITY_MAP[raw] ?? {
      label: raw,
      bg: "bg-muted",
      text: "text-muted-foreground",
      border: "border-border",
    }
  );
}

// ── Client name formatting ───────────────────────────────────
export function formatClientName(raw: string | null | undefined): string {
  if (!raw) return "Unassigned";
  const cleaned = raw.replace(/,+\s*$/g, "").trim();
  return cleaned || "Unassigned";
}

// ── Currency formatting ──────────────────────────────────────
export function formatCurrency(cents: number | null | undefined): string {
  if (cents == null) return "Unset";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(cents / 100);
}
