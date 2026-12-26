export const cadences = [
  "weekly",
  "biweekly",
  "monthly",
  "quarterly",
  "yearly",
] as const;
type Cadence = (typeof cadences)[number];
export type CalendarAnchor = number | "month-end";

const dayMs = 86_400_000;
const monthsPerCadence = { monthly: 1, quarterly: 3, yearly: 12 };

/** Capture the original UTC day before any short month can clamp it. */
export function calendarAnchor(date: Date): CalendarAnchor {
  const monthEnd = new Date(date);
  monthEnd.setUTCMonth(date.getUTCMonth() + 1, 0);
  const day = date.getUTCDate();
  return day === monthEnd.getUTCDate() ? "month-end" : day;
}

/** Move by whole calendar intervals in UTC and coalesce missed runs. */
export function advanceNextRun(
  date: Date,
  cadence: Cadence,
  interval: number,
  now: Date,
  anchor: CalendarAnchor,
) {
  if (cadence === "weekly" || cadence === "biweekly") {
    const period = (cadence === "weekly" ? 7 : 14) * interval * dayMs;
    const cycles = Math.max(
      1,
      Math.floor((now.getTime() - date.getTime()) / period) + 1,
    );
    return new Date(date.getTime() + cycles * period);
  }

  const months = monthsPerCadence[cadence] * interval;
  const elapsedMonths =
    (now.getUTCFullYear() - date.getUTCFullYear()) * 12 +
    now.getUTCMonth() -
    date.getUTCMonth();
  const cycles = Math.max(1, Math.floor(elapsedMonths / months));
  function atCycle(cycle: number) {
    const target = new Date(date);
    target.setUTCMonth(date.getUTCMonth() + cycle * months + 1, 0);
    if (anchor !== "month-end") {
      target.setUTCDate(Math.min(anchor, target.getUTCDate()));
    }
    return target;
  }

  const next = atCycle(cycles);
  return next > now ? next : atCycle(cycles + 1);
}

/** Return a UTC invoice date offset by whole days. */
export function dateWithOffset(date: string | Date, days: number) {
  return new Date(new Date(date).getTime() + days * dayMs)
    .toISOString()
    .slice(0, 10);
}
