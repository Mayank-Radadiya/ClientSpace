"use client";

import { Button } from "@/components/ui/button";
import type { RouterOutputs } from "@/lib/trpc/client";

export type Schedule =
  RouterOutputs["recurringInvoices"]["listSchedules"]["schedules"][number];
const dateTimeFormat = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

export function billingDateTime(date: string | Date) {
  return `${dateTimeFormat.format(new Date(date))} UTC`;
}

function cadenceLabel(schedule: Schedule) {
  const { cadence, intervalCount } = schedule;
  if (intervalCount === 1) return cadence[0]?.toUpperCase() + cadence.slice(1);
  const units = {
    weekly: "weeks",
    biweekly: "weeks",
    monthly: "months",
    quarterly: "quarters",
    yearly: "years",
  };
  return `Every ${intervalCount * (cadence === "biweekly" ? 2 : 1)} ${units[cadence]}`;
}

export function ScheduleList({
  schedules,
  busy,
  onEdit,
  onPreview,
  onToggle,
  onDelete,
}: {
  schedules: Schedule[];
  busy: boolean;
  onEdit: (schedule: Schedule) => void;
  onPreview: (schedule: Schedule) => void;
  onToggle: (schedule: Schedule) => void;
  onDelete: (schedule: Schedule) => void;
}) {
  return (
    <ul className="divide-border divide-y">
      {schedules.map((schedule) => (
        <li
          key={schedule.id}
          className="grid gap-3 px-4 py-4 md:grid-cols-[minmax(0,1fr)_auto_auto] md:items-center"
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <h3 className="min-w-0 text-sm font-semibold break-words">
                {schedule.title}
              </h3>
              <span className="border-border text-muted-foreground rounded-full border px-2 py-0.5 text-xs">
                {schedule.active ? "Active" : "Paused"}
              </span>
            </div>
            <p className="text-muted-foreground mt-1 text-sm break-words">
              {schedule.clientName}
              {schedule.projectName && ` · ${schedule.projectName}`}
            </p>
          </div>
          <div className="min-w-0 text-sm tabular-nums">
            <p>
              {cadenceLabel(schedule)} · {schedule.currency}
            </p>
            <p className="text-muted-foreground">
              Next run {billingDateTime(schedule.nextRunAt)}
            </p>
          </div>
          <div className="flex flex-wrap gap-1 md:justify-end">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onPreview(schedule)}
              disabled={busy}
            >
              Preview
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onEdit(schedule)}
              disabled={busy}
            >
              Edit
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onToggle(schedule)}
              disabled={busy}
            >
              {schedule.active ? "Pause" : "Resume"}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onDelete(schedule)}
              disabled={busy}
            >
              Delete
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}
