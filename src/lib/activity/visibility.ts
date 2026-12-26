import { TRPCError } from "@trpc/server";

/** Client feeds expose only events intended for the portal. */
export const CLIENT_VISIBLE_ACTIVITY_EVENTS = [
  "project_created",
  "status_changed",
  "file_uploaded",
  "file_approved",
  "changes_requested",
  "invoice_status_changed",
  "milestone_completed",
] as const;

/** Require workspace team membership before returning raw activity. */
export function requireActivityTeam(role: string) {
  if (role !== "owner" && role !== "admin" && role !== "member") {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Workspace activity is available to team members.",
    });
  }
}
