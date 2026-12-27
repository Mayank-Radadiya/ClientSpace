"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { RouterOutputs } from "@/trpc/client";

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
          className="grid gap-3 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto] lg:px-5 xl:grid-cols-[minmax(0,1fr)_15rem_18rem] xl:items-center"
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h3 className="min-w-0 text-sm font-semibold break-words">
                {schedule.title}
              </h3>
              <Badge variant={schedule.active ? "success" : "info"}>
                {schedule.active ? "Active" : "Paused"}
              </Badge>
            </div>
            <p className="text-muted-foreground mt-1 text-sm break-words">
              {schedule.clientName}
              {schedule.projectName && ` · ${schedule.projectName}`}
            </p>
          </div>
          <dl className="min-w-0 text-sm tabular-nums">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <dt className="text-muted-foreground text-xs">Cadence</dt>
              <dd className="font-medium">
                {cadenceLabel(schedule)} · {schedule.currency}
              </dd>
            </div>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
              <dt className="text-muted-foreground text-xs">Next run</dt>
              <dd>
                <time dateTime={new Date(schedule.nextRunAt).toISOString()}>
                  {billingDateTime(schedule.nextRunAt)}
                </time>
              </dd>
            </div>
          </dl>
          <div className="flex flex-wrap gap-1 sm:col-span-2 xl:col-span-1 xl:justify-end">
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
              className="hover:bg-danger-soft hover:text-danger"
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
