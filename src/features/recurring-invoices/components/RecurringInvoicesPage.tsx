"use client";

import Link from "next/link";
import { ArrowLeft, CalendarClock, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { trpc } from "@/trpc/client";
import { reminderLabels, reminderStages } from "../schemas";
import { billingDialogClass, ScheduleDialog } from "./ScheduleDialog";
import { billingDateTime, ScheduleList, type Schedule } from "./ScheduleList";

type Action = { type: "preview" | "delete"; schedule: Schedule };

function CollectionStatus({
  pending,
  onRetry,
  label,
}: {
  pending: boolean;
  label: string;
  onRetry: () => void;
}) {
  if (pending) {
    return (
      <div
        className="divide-border divide-y"
        aria-busy="true"
        aria-label={`Loading ${label}`}
      >
        {[1, 2, 3].map((row) => (
          <div
            key={row}
            aria-hidden="true"
            className="grid gap-3 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto]"
          >
            <div className="space-y-2">
              <Skeleton className="h-5 w-44 max-w-full motion-reduce:animate-none" />
              <Skeleton className="h-4 w-32 motion-reduce:animate-none" />
            </div>
            <div className="space-y-2">
              <Skeleton className="h-4 w-24 motion-reduce:animate-none" />
              <Skeleton className="h-4 w-40 motion-reduce:animate-none" />
            </div>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-2 px-4 py-4 text-sm"
    >
      Could not load {label}.
      <Button size="sm" variant="outline" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}

function Pagination({
  page,
  hasMore,
  setPage,
}: {
  page: number;
  hasMore: boolean;
  setPage: (page: number) => void;
}) {
  if (!page && !hasMore) return null;
  return (
    <div className="border-border flex items-center justify-between gap-2 border-t px-4 py-2">
      <Button
        variant="outline"
        size="sm"
        disabled={!page}
        onClick={() => setPage(page - 1)}
      >
        Previous
      </Button>
      <span className="text-muted-foreground text-sm tabular-nums">
        Page {page + 1}
      </span>
      <Button
        variant="outline"
        size="sm"
        disabled={!hasMore}
        onClick={() => setPage(page + 1)}
      >
        Next
      </Button>
    </div>
  );
}

export function RecurringInvoicesPage({ scope }: { scope: string }) {
  const [schedulePage, setSchedulePage] = useState(0);
  const [historyPage, setHistoryPage] = useState(0);
  const [editing, setEditing] = useState<Schedule | null>();
  const [action, setAction] = useState<Action | null>(null);
  const utils = trpc.useUtils();
  const schedules = trpc.recurringInvoices.listSchedules.useQuery({
    scope,
    page: schedulePage,
  });
  const history = trpc.recurringInvoices.listReminderHistory.useQuery({
    scope,
    page: historyPage,
  });

  function refreshSchedules(message: string) {
    toast.success(message);
    void utils.recurringInvoices.listSchedules.invalidate();
  }

  const toggle = trpc.recurringInvoices.toggleActive.useMutation({
    onSuccess: ({ active }) =>
      refreshSchedules(active ? "Schedule resumed" : "Schedule paused"),
    onError: (error) => toast.error(error.message),
  });
  return (
    <div className="space-y-6 pointer-coarse:[&_button]:min-h-11 pointer-coarse:[&_button]:min-w-11">
      <header className="space-y-3">
        <Link
          href="/invoices"
          className="text-link inline-flex items-center gap-1.5 rounded-sm text-sm underline-offset-4 hover:underline pointer-coarse:min-h-11"
        >
          <ArrowLeft size={16} aria-hidden="true" /> Invoices
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">
            Recurring invoices
          </h1>
          <Button onClick={() => setEditing(null)}>
            <Plus aria-hidden="true" /> Create schedule
          </Button>
        </div>
      </header>

      <section
        aria-labelledby="schedules-heading"
        className="border-border bg-card overflow-hidden rounded-(--radius-panel) border shadow-(--shadow-panel)"
      >
        <h2
          id="schedules-heading"
          className="border-border border-b px-4 py-3 text-sm font-semibold lg:px-5"
        >
          Schedules
        </h2>
        {schedules.isPending || schedules.isError ? (
          <CollectionStatus
            pending={schedules.isPending}
            label="schedules"
            onRetry={() => void schedules.refetch()}
          />
        ) : schedules.data.schedules.length ? (
          <ScheduleList
            schedules={schedules.data.schedules}
            busy={toggle.isPending}
            onEdit={setEditing}
            onPreview={(schedule) => setAction({ type: "preview", schedule })}
            onToggle={({ id, active }) =>
              toggle.mutate({ scope, id, active: !active })
            }
            onDelete={(schedule) => {
              setAction({ type: "delete", schedule });
            }}
          />
        ) : (
          <div className="space-y-1.5 px-4 py-6 lg:px-5">
            <span className="bg-muted text-muted-foreground mb-1 inline-flex size-9 items-center justify-center rounded-lg">
              <CalendarClock className="size-4" aria-hidden="true" />
            </span>
            <p className="text-sm font-medium">No schedules yet</p>
            <p className="text-muted-foreground text-sm">
              Create a schedule to generate invoices on a regular cadence.
            </p>
          </div>
        )}
        <Pagination
          page={schedulePage}
          hasMore={Boolean(schedules.data?.hasMore)}
          setPage={setSchedulePage}
        />
      </section>

      <section
        aria-labelledby="reminders-heading"
        className="border-border bg-card overflow-hidden rounded-(--radius-panel) border shadow-(--shadow-panel)"
      >
        <h2
          id="reminders-heading"
          className="border-border border-b px-4 py-3 text-sm font-semibold lg:px-5"
        >
          Payment reminder history
        </h2>
        {history.isPending || history.isError ? (
          <CollectionStatus
            pending={history.isPending}
            label="payment reminders"
            onRetry={() => void history.refetch()}
          />
        ) : history.data.reminders.length ? (
          <ul className="divide-border divide-y">
            {history.data.reminders.map((reminder) => {
              const stage = reminderStages.find(
                (value) => value === reminder.reminderType,
              );
              return (
                <li
                  key={reminder.id}
                  className="grid gap-1 px-4 py-3 text-sm sm:grid-cols-[8rem_minmax(0,1fr)_auto] sm:gap-3"
                >
                  <Link
                    href={`/invoices/${reminder.invoiceId}`}
                    className="text-link inline-flex w-fit items-center rounded-sm font-medium tabular-nums underline-offset-4 hover:underline pointer-coarse:min-h-11"
                  >
                    <span className="font-mono">
                      INV-{reminder.invoiceNumber}
                    </span>
                  </Link>
                  <p className="min-w-0 break-words">
                    {stage && reminderLabels[stage]} · {reminder.recipientEmail}
                  </p>
                  <time
                    dateTime={new Date(reminder.sentAt).toISOString()}
                    className="text-muted-foreground tabular-nums"
                  >
                    {billingDateTime(reminder.sentAt)}
                  </time>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-muted-foreground px-4 py-7 text-sm">
            No payment reminders have been sent.
          </p>
        )}
        <Pagination
          page={historyPage}
          hasMore={Boolean(history.data?.hasMore)}
          setPage={setHistoryPage}
        />
      </section>

      {editing !== undefined && (
        <ScheduleDialog
          schedule={editing}
          scope={scope}
          onClose={() => setEditing(undefined)}
          onSuccess={(message) => {
            setSchedulePage(0);
            refreshSchedules(message);
          }}
        />
      )}
      {action && (
        <ScheduleActionDialog
          key={action.type + action.schedule.id}
          scope={scope}
          action={action}
          refreshSchedules={refreshSchedules}
          onClose={() =>
            setAction((current) => (current === action ? null : current))
          }
          onDeleted={() => {
            if (schedules.data?.schedules.length === 1)
              setSchedulePage(Math.max(0, schedulePage - 1));
          }}
        />
      )}
    </div>
  );
}

function ScheduleActionDialog({
  scope,
  action,
  onClose,
  refreshSchedules,
  onDeleted,
}: {
  scope: string;
  action: Action;
  onClose: () => void;
  refreshSchedules: (message: string) => void;
  onDeleted: () => void;
}) {
  // Each mounted action owns its mutation observers and dialog reference.
  const actionDialog = useRef<HTMLDialogElement>(null);
  const remove = trpc.recurringInvoices.deleteSchedule.useMutation({
    onSuccess: () => {
      actionDialog.current?.close();
      if (actionDialog.current) onDeleted();
      refreshSchedules("Schedule deleted");
    },
  });
  const preview = trpc.recurringInvoices.runNow.useMutation();
  const run = trpc.recurringInvoices.runNow.useMutation({
    onSuccess: () => {
      actionDialog.current?.close();
      refreshSchedules("Invoice queued");
    },
  });

  const { mutate: requestPreview } = preview;
  const schedule = action.schedule;
  const loadPreview = () =>
    requestPreview({
      scope,
      id: schedule.id,
      nextRunAt: schedule.nextRunAt,
      preview: true,
    });
  useEffect(() => {
    if (actionDialog.current?.open) return;
    actionDialog.current?.showModal();
    if (action.type === "preview")
      requestPreview({
        scope,
        id: schedule.id,
        nextRunAt: schedule.nextRunAt,
        preview: true,
      });
  }, [action.type, scope, schedule, requestPreview]);
  return (
    <dialog
      ref={actionDialog}
      aria-labelledby="billing-action-title"
      onClose={onClose}
      className={`max-w-md ${billingDialogClass}`}
    >
      <h1 id="billing-action-title" className="text-lg font-semibold">
        {action.type === "delete" ? "Delete schedule?" : "Invoice preview"}
      </h1>
      <p className="text-muted-foreground mt-1 text-sm break-words">
        {action.schedule.title}
      </p>
      {action.type === "preview" && (
        <div className="mt-4 space-y-2 text-sm">
          {preview.isPending && <p role="status">Loading preview…</p>}
          {preview.error && (
            <div role="alert" className="space-y-2">
              <p className="text-destructive">{preview.error.message}</p>
              <Button size="sm" variant="outline" onClick={loadPreview}>
                Retry
              </Button>
            </div>
          )}
          {preview.data && (
            <>
              <dl className="[&_dt]:text-muted-foreground grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2 tabular-nums [&_dd]:text-right">
                <dt>Total</dt>
                <dd>
                  {new Intl.NumberFormat("en", {
                    style: "currency",
                    currency: preview.data.currency,
                  }).format(preview.data.total / 100)}
                </dd>
                <dt>Due date if run today</dt>
                <dd>{preview.data.dueDate}</dd>
              </dl>
              {!preview.data.canRun && (
                <p className="text-muted-foreground">
                  Run now is available when the schedule is active and due.
                </p>
              )}
              {preview.data.canRun && action.schedule.autoSend && (
                <p className="text-muted-foreground">
                  This schedule can email the invoice automatically.
                </p>
              )}
            </>
          )}
        </div>
      )}
      {action.type === "delete" && (
        <p className="mt-4 text-sm">
          Future invoices from this schedule will stop.
        </p>
      )}
      {(action.type === "delete" ? remove.error : run.error) && (
        <p role="alert" className="text-destructive mt-2 text-sm">
          {(action.type === "delete" ? remove.error : run.error)?.message}
        </p>
      )}
      <div className="mt-5 flex justify-end gap-2">
        <Button
          autoFocus
          variant="outline"
          onClick={() => actionDialog.current?.close()}
        >
          {action.type === "delete" ? "Cancel" : "Close"}
        </Button>
        {action.type === "delete" ? (
          <Button
            variant="destructive"
            disabled={remove.isPending}
            onClick={() => remove.mutate({ scope, id: action.schedule.id })}
          >
            {remove.isPending ? "Deleting…" : "Delete schedule"}
          </Button>
        ) : (
          <Button
            disabled={!preview.data?.canRun || run.isPending}
            onClick={() =>
              run.mutate({
                scope,
                id: action.schedule.id,
                nextRunAt: action.schedule.nextRunAt,
                preview: false,
              })
            }
          >
            {run.isPending ? "Queuing…" : "Run now"}
          </Button>
        )}
      </div>
    </dialog>
  );
}
