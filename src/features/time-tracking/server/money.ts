import { sql } from "drizzle-orm";
import { timeEntries } from "@/db/schema";

/** Calculates the amount for an individual time entry, matching PostgreSQL's positive half-up rounding. */
export function roundedEntryCents(
  durationMinutes: number,
  hourlyRateCents: number,
) {
  return Math.round((durationMinutes * hourlyRateCents) / 60);
}

/** Rounds rows before summing so time reports reconcile with invoice line items. */
export const roundedEntryCentsSql = sql`round(${timeEntries.durationMinutes}::numeric * ${timeEntries.hourlyRateCents} / 60)`;
