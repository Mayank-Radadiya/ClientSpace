"use client";

import Link from "next/link";
import { ArrowLeft, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc/client";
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
          <div key={row} aria-hidden="true" className="space-y-2 px-4 py-4">
            <div className="bg-muted h-4 w-44 max-w-full rounded" />
            <div className="bg-muted h-3 w-32 rounded" />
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
  const actionDialog = useRef<HTMLDialogElement>(null);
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
  const remove = trpc.recurringInvoices.deleteSchedule.useMutation({
    onSuccess: () => {
      actionDialog.current?.close();
      if (schedules.data?.schedules.length === 1)
        setSchedulePage(Math.max(0, schedulePage - 1));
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

  useEffect(() => {
    if (action && !actionDialog.current?.open)
      actionDialog.current?.showModal();
  }, [action]);

  function showPreview(schedule: Schedule) {
    run.reset();
    setAction({ type: "preview", schedule });
    preview.mutate({
      scope,
      id: schedule.id,
      nextRunAt: schedule.nextRunAt,
      preview: true,
    });
  }

  return (
    <div className="space-y-6">
      <header className="space-y-3">
        <Link
          href="/invoices"
          className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-sm"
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
        className="border-border bg-card rounded-xl border"
      >
        <h2
          id="schedules-heading"
          className="border-border border-b px-4 py-3 text-base font-semibold"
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
            onPreview={showPreview}
            onToggle={({ id, active }) =>
              toggle.mutate({ scope, id, active: !active })
            }
            onDelete={(schedule) => {
              remove.reset();
              setAction({ type: "delete", schedule });
            }}
          />
        ) : (
          <div className="space-y-1 px-4 py-7">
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
        className="border-border bg-card rounded-xl border"
      >
        <h2
          id="reminders-heading"
          className="border-border border-b px-4 py-3 text-base font-semibold"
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
                    className="text-primary font-medium tabular-nums underline-offset-4 hover:underline"
                  >
                    Invoice #{reminder.invoiceNumber}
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
        <dialog
          ref={actionDialog}
          aria-labelledby="billing-action-title"
          onClose={() => setAction(null)}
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
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => showPreview(action.schedule)}
                  >
                    Retry
                  </Button>
                </div>
              )}
              {preview.data && (
                <>
                  <dl className="grid grid-cols-[1fr_auto] gap-2 tabular-nums">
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
      )}
    </div>
  );
}
