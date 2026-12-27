"use client";

import {
  useDeferredValue,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  CURRENCIES,
  MAX_INVOICE_LINE_ITEMS,
} from "@/features/invoices/schemas";
import { trpc } from "@/trpc/client";
import { cadences } from "../recurrence";
import { createScheduleInput } from "../schemas";
import type { Schedule } from "./ScheduleList";

const controlClass =
  "border-control bg-background w-full min-w-0 rounded-lg border px-2.5 py-2 text-sm enabled:hover:border-accent-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60 pointer-coarse:min-h-11";
const labelClass =
  "grid min-w-0 gap-1.5 text-xs font-medium [&_input[type=number]]:tabular-nums [&_input[type=datetime-local]]:tabular-nums pointer-coarse:[&_input]:min-h-11";
export const billingDialogClass =
  "bg-popover text-popover-foreground border-border-strong m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-auto overscroll-contain rounded-(--radius-panel) border p-4 shadow-(--shadow-popover) backdrop:overflow-hidden backdrop:overscroll-contain backdrop:bg-(--inv-backdrop) sm:p-6 pointer-coarse:[&_button]:min-h-11 pointer-coarse:[&_button]:min-w-11";

export function ScheduleDialog({
  schedule,
  scope,
  onClose,
  onSuccess,
}: {
  schedule: Schedule | null;
  scope: string;
  onClose: () => void;
  onSuccess: (message: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [clientId, setClientId] = useState(schedule?.clientId ?? "");
  const [projectId, setProjectId] = useState(schedule?.projectId ?? "");
  const [clientSearch, setClientSearch] = useState("");
  const [projectSearch, setProjectSearch] = useState("");
  const [validation, setValidation] = useState("");
  const [lines, setLines] = useState(() =>
    Array.from(
      { length: Math.max(1, schedule?.lineItems.length ?? 0) },
      (_, index) => index,
    ),
  );
  const nextLine = useRef(lines.length);
  const targets = trpc.recurringInvoices.listTargets.useQuery({
    scope,
    clientId: clientId || undefined,
    projectId: projectId || undefined,
    clientSearch: useDeferredValue(clientSearch),
    projectSearch: useDeferredValue(projectSearch),
  });
  const create = trpc.recurringInvoices.createSchedule.useMutation();
  const update = trpc.recurringInvoices.updateSchedule.useMutation();
  const saving = create.isPending || update.isPending;
  const initialRun = schedule?.nextRunAt ?? new Date().toISOString();
  const initialDisplayedRun = initialRun.slice(0, 16);

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const run = String(data.get("nextRunAt"));
    const parsed = createScheduleInput.safeParse({
      scope,
      title: data.get("title"),
      clientId,
      projectId: projectId || null,
      cadence: data.get("cadence"),
      nextRunAt: run === initialDisplayedRun ? initialRun : `${run}:00.000Z`,
      currency: data.get("currency"),
      intervalCount: Number(data.get("intervalCount")),
      dueDays: Number(data.get("dueDays")),
      taxRateBp: Math.round(Number(data.get("taxPercent")) * 100),
      notes: String(data.get("notes") ?? "").trim() || null,
      lineItems: lines.map((key) => ({
        description: String(data.get(`description-${key}`) ?? "").trim(),
        quantity: Number(data.get(`quantity-${key}`)),
        unitPriceCents: Math.round(Number(data.get(`price-${key}`)) * 100),
      })),
      autoSend: data.has("autoSend"),
    });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      setValidation(
        issue?.path[0] === "lineItems" && issue.path.length === 1
          ? issue.message
          : "Check the schedule fields and enter a positive quantity and price for each item.",
      );
      return;
    }
    setValidation("");
    try {
      if (schedule)
        await update.mutateAsync({ ...parsed.data, id: schedule.id });
      else await create.mutateAsync(parsed.data);
      dialog.current?.close();
      onSuccess(schedule ? "Schedule updated" : "Schedule created");
    } catch (error) {
      setValidation(
        error instanceof Error
          ? error.message
          : "Could not save the schedule. Try again.",
      );
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="schedule-dialog-title"
      onClose={onClose}
      className={`max-w-2xl ${billingDialogClass}`}
    >
      <h1
        id="schedule-dialog-title"
        className="border-border border-b pb-3 text-xl font-semibold tracking-tight"
      >
        {schedule ? "Edit schedule" : "Create schedule"}
      </h1>
      <form className="mt-4 space-y-4" onSubmit={submit}>
        <label className={labelClass}>
          Schedule name
          <Input
            name="title"
            defaultValue={schedule?.title}
            required
            maxLength={120}
            autoFocus
            nativeInput
          />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <label className={labelClass}>
              Find a client
              <Input
                type="search"
                value={clientSearch}
                maxLength={100}
                onChange={(event) => setClientSearch(event.target.value)}
              />
            </label>
            <label className={labelClass}>
              Client
              <select
                className={controlClass}
                value={clientId}
                required
                onChange={(event) => {
                  setClientId(event.target.value);
                  setProjectId("");
                  setProjectSearch("");
                }}
              >
                <option value="">
                  {targets.isPending ? "Loading clients…" : "Select a client"}
                </option>
                {schedule &&
                  clientId === schedule.clientId &&
                  !targets.data?.clients.some(
                    (client) => client.id === clientId,
                  ) && <option value={clientId}>{schedule.clientName}</option>}
                {targets.data?.clients.map((client) => (
                  <option key={client.id} value={client.id}>
                    {client.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="space-y-2">
            <label className={labelClass}>
              Find a project
              <Input
                type="search"
                value={projectSearch}
                maxLength={100}
                onChange={(event) => setProjectSearch(event.target.value)}
                disabled={!clientId}
              />
            </label>
            <label className={labelClass}>
              Project (optional)
              <select
                className={controlClass}
                value={projectId}
                onChange={(event) => setProjectId(event.target.value)}
                disabled={!clientId}
              >
                <option value="">No project</option>
                {schedule &&
                  projectId === schedule.projectId &&
                  !targets.data?.projects.some(
                    (project) => project.id === projectId,
                  ) && (
                    <option value={projectId}>{schedule.projectName}</option>
                  )}
                {targets.data?.projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
        {targets.isError && (
          <div
            role="alert"
            className="text-destructive flex flex-wrap items-center gap-2 text-sm"
          >
            Could not load clients and projects.
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void targets.refetch()}
            >
              Retry
            </Button>
          </div>
        )}
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <label className={labelClass}>
            Cadence
            <select
              className={controlClass}
              name="cadence"
              defaultValue={schedule?.cadence ?? "monthly"}
            >
              {cadences.map((cadence) => (
                <option key={cadence} value={cadence}>
                  {cadence.charAt(0).toUpperCase() + cadence.slice(1)}
                </option>
              ))}
            </select>
          </label>
          <label className={labelClass}>
            Repeat every
            <Input
              type="number"
              name="intervalCount"
              min="1"
              max="1000"
              required
              defaultValue={schedule?.intervalCount ?? 1}
            />
          </label>
          <label className={labelClass}>
            Currency
            <select
              className={controlClass}
              name="currency"
              defaultValue={schedule?.currency ?? "USD"}
            >
              {CURRENCIES.map((currency) => (
                <option key={currency}>{currency}</option>
              ))}
            </select>
          </label>
          <label className={labelClass}>
            Due after (days)
            <Input
              type="number"
              name="dueDays"
              min="0"
              max="3650"
              required
              defaultValue={schedule?.dueDays ?? 30}
            />
          </label>
          <label className={labelClass}>
            Tax (%)
            <Input
              type="number"
              name="taxPercent"
              min="0"
              max="100"
              step="0.01"
              required
              defaultValue={(schedule?.taxRateBp ?? 0) / 100}
            />
          </label>
          <label className={`${labelClass} col-span-2 sm:col-span-3`}>
            Next run (UTC)
            <Input
              type="datetime-local"
              name="nextRunAt"
              required
              defaultValue={initialDisplayedRun}
            />
          </label>
        </div>
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-semibold">Line items</legend>
          {lines.map((key, index) => {
            const item = schedule?.lineItems[key];
            return (
              <div
                key={key}
                className="border-border bg-background focus-within:border-border-strong grid grid-cols-2 items-end gap-2 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_5rem_7rem_auto]"
              >
                <label className={`${labelClass} col-span-2 sm:col-span-1`}>
                  Description
                  <Input
                    name={`description-${key}`}
                    required
                    maxLength={500}
                    defaultValue={item?.description}
                  />
                </label>
                <label className={labelClass}>
                  Quantity
                  <Input
                    name={`quantity-${key}`}
                    type="number"
                    min="0.01"
                    max="10000"
                    step="0.01"
                    required
                    defaultValue={item?.quantity ?? 1}
                  />
                </label>
                <label className={labelClass}>
                  Unit price
                  <Input
                    name={`price-${key}`}
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    className="[&_input]:text-right"
                    defaultValue={
                      item ? (item.unitPriceCents / 100).toFixed(2) : undefined
                    }
                  />
                </label>
                {lines.length > 1 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="hover:bg-danger-soft hover:text-danger justify-self-start"
                    aria-label={`Remove item ${index + 1}`}
                    onClick={() =>
                      setLines((current) =>
                        current.filter((line) => line !== key),
                      )
                    }
                  >
                    Remove
                  </Button>
                )}
              </div>
            );
          })}
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={lines.length >= MAX_INVOICE_LINE_ITEMS}
            onClick={() => {
              const key = nextLine.current++;
              setLines((current) => [...current, key]);
            }}
          >
            Add item
          </Button>
        </fieldset>
        <label className={labelClass}>
          Invoice notes (optional)
          <textarea
            className={controlClass}
            name="notes"
            rows={2}
            maxLength={2000}
            defaultValue={schedule?.notes ?? ""}
          />
        </label>
        <label className="flex cursor-pointer items-center gap-2 text-sm pointer-coarse:min-h-11">
          <input
            type="checkbox"
            name="autoSend"
            className="accent-primary focus-visible:outline-ring size-4 shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2"
            defaultChecked={schedule?.autoSend}
          />
          Email invoices automatically when the client can receive them
        </label>
        {validation && (
          <p role="alert" className="text-destructive text-sm">
            {validation}
          </p>
        )}
        <div className="border-border flex flex-wrap justify-end gap-2 border-t pt-4">
          <Button
            type="button"
            variant="outline"
            onClick={() => dialog.current?.close()}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={saving || targets.isPending || targets.isError}
          >
            {saving ? "Saving…" : "Save schedule"}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
