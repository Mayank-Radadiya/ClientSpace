import type { ClientDisplayStatus } from "./client.types";

export const STATUS_STYLES: Record<ClientDisplayStatus, string> = {
  active: "bg-success-soft text-success border-success/20",
  inactive: "bg-muted text-muted-foreground border-border",
  pending: "bg-warning-soft text-warning border-warning/20",
  archived: "bg-muted text-muted-foreground border-border",
};

export const STATUS_DOT: Record<ClientDisplayStatus, string> = {
  active: "bg-success",
  inactive: "bg-muted-foreground",
  pending: "bg-warning",
  archived: "bg-muted-foreground",
};

export const CUBIC_BEZIER = [0.25, 1, 0.5, 1] as const;
