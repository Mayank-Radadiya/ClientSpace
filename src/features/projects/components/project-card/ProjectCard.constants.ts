import {
  AlertTriangle,
  Archive,
  Calendar,
  CheckCircle2,
  Circle,
  Clock,
  PauseCircle,
  RotateCcw,
  type LucideIcon,
} from "lucide-react";

export type ProjectStatus =
  | "not_started"
  | "in_progress"
  | "review"
  | "completed"
  | "on_hold"
  | "archived";

export type ProjectPriority = "low" | "medium" | "high" | "urgent";

export type ProjectCardData = {
  id: string;
  name: string;
  status: ProjectStatus;
  priority: ProjectPriority;
  deadline: string | null;
  startDate: string | null;
  isOverdue: boolean;
  client?: {
    companyName: string | null;
    contactName: string | null;
    email: string;
  } | null;
  clientCompanyName?: string | null;
  clientEmail?: string | null;
  milestoneProgress?: number | null;
  tags: string[] | null;
  description: string | null;
  budget: number | null;
  createdAt: string | Date;
};

/* ─── Industrial Antigravity Status Colors ──────────────────────────── */

type StatusVisual = {
  /** CSS color token for dots, lines, fills */
  hex: string;
  /** Tailwind bg at 10% opacity */
  bg: string;
  /** Text color */
  text: string;
  /** Border at 25% opacity */
  border: string;
  /** Solid dot bg */
  dot: string;
  /** Lucide icon component */
  icon: LucideIcon;
  /** Left-edge / top-edge line inline style color */
  lineColor: string;
  /** Light theme: faint tinted background for status pills */
  lightBg: string;
};

type PriorityVisual = {
  hex: string;
  dot: string;
  text: string;
};

export const STATUS_CONFIG: Record<ProjectStatus, StatusVisual> = {
  not_started: {
    hex: "var(--muted-foreground)",
    bg: "bg-muted-foreground/8",
    text: "text-muted-foreground",
    border: "border-muted-foreground/20",
    dot: "bg-muted-foreground",
    icon: Circle,
    lineColor: "var(--muted-foreground)",
    lightBg: "bg-muted-foreground/6",
  },
  in_progress: {
    hex: "var(--primary)",
    bg: "bg-primary/8",
    text: "text-primary",
    border: "border-primary/20",
    dot: "bg-primary",
    icon: RotateCcw,
    lineColor: "var(--primary)",
    lightBg: "bg-primary/6",
  },
  review: {
    hex: "var(--warning)",
    bg: "bg-warning/8",
    text: "text-warning",
    border: "border-warning/20",
    dot: "bg-warning",
    icon: Clock,
    lineColor: "var(--warning)",
    lightBg: "bg-warning/6",
  },
  completed: {
    hex: "var(--success)",
    bg: "bg-success/8",
    text: "text-success",
    border: "border-success/20",
    dot: "bg-success",
    icon: CheckCircle2,
    lineColor: "var(--success)",
    lightBg: "bg-success/6",
  },
  on_hold: {
    hex: "var(--warning)",
    bg: "bg-warning/8",
    text: "text-warning",
    border: "border-warning/20",
    dot: "bg-warning",
    icon: PauseCircle,
    lineColor: "var(--warning)",
    lightBg: "bg-warning/6",
  },
  archived: {
    hex: "var(--muted-foreground)",
    bg: "bg-muted-foreground/8",
    text: "text-muted-foreground",
    border: "border-muted-foreground/20",
    dot: "bg-muted-foreground",
    icon: Archive,
    lineColor: "var(--muted-foreground)",
    lightBg: "bg-muted-foreground/6",
  },
};

export const PRIORITY_CONFIG: Record<ProjectPriority, PriorityVisual> = {
  low: {
    hex: "var(--success)",
    dot: "bg-success",
    text: "text-success",
  },
  medium: {
    hex: "var(--warning)",
    dot: "bg-warning",
    text: "text-warning",
  },
  high: {
    hex: "var(--destructive)",
    dot: "bg-destructive",
    text: "text-destructive",
  },
  urgent: {
    hex: "var(--destructive)",
    dot: "bg-destructive",
    text: "text-destructive",
  },
};

export const DEADLINE_ICONS = {
  overdue: AlertTriangle,
  soon: Clock,
  date: Calendar,
} as const;

/* ─── Shared Design Tokens (Industrial Antigravity) ─────────────────── */

export const ANTIGRAVITY = {
  /** Spring-like easing for smooth deceleration */
  cubic: [0.16, 1, 0.3, 1] as [number, number, number, number],
  /** SVG noise overlay data URI */
  noise: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E")`,
  /** Deep Space background (dark) */
  bg: "var(--background)",
  /** Light theme background */
  bgLight: "var(--background)",
  /** Panel surface translucent (dark) */
  surface: "color-mix(in srgb, var(--card) 50%, transparent)",
  /** Light theme card surface */
  surfaceLight: "var(--card)",
  /** Light theme border */
  borderLight: "var(--border)",
  /** Light theme primary text */
  textLight: "var(--foreground)",
  /** Light theme secondary text */
  textMutedLight: "var(--muted-foreground)",
  /** Primary gradient */
  gradient: "var(--primary)",
  /** Cyan accent */
  cyan: "var(--primary)",
  /** Blue accent */
  blue: "var(--primary)",
} as const;

/** @deprecated Use ANTIGRAVITY instead */
export const OBSIDIAN = ANTIGRAVITY;
