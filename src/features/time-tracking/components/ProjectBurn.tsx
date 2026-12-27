"use client";

import { useState, type FormEvent } from "react";
import { ChartNoAxesColumn } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { trpc } from "@/trpc/client";
import { MAX_DB_INTEGER } from "../schemas";
import { showMinutes, showMoney, TimeLoadError } from "./TimeEntries";

export function ProjectBurn({
  projectId,
  canManage,
  scope,
}: {
  projectId?: string;
  canManage: boolean;
  scope: string;
}) {
  const query = trpc.timeTracking.getProjectBurn.useQuery(
    { scope, projectId: projectId ?? "" },
    { enabled: Boolean(projectId), refetchOnMount: "always" },
  );
  const utils = trpc.useUtils();
  const [editing, setEditing] = useState(false);
  const updateBudget = trpc.timeTracking.updateBudget.useMutation({
    onSuccess: async () => {
      toast.success("Project time budget updated.");
      await utils.timeTracking.getProjectBurn.invalidate({ scope, projectId });
      setEditing(false);
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!projectId || updateBudget.isPending) return;
    const value = new FormData(event.currentTarget).get("minutes");
    updateBudget.mutate({
      projectId,
      budgetMinutes: value === "" ? null : Number(value),
    });
  }

  const burn = query.data;
  const budget = canManage ? (burn?.budgetMinutes ?? null) : null;
  const title = canManage ? "Project time budget" : "Your unbilled time";
  const over =
    budget !== null && burn ? Math.max(0, burn.loggedMinutes - budget) : 0;

  return (
    <aside
      aria-labelledby="project-burn-title"
      className="bg-card text-card-foreground min-w-0 rounded-(--radius-panel) border shadow-(--shadow-panel)"
    >
      <div className="border-border flex items-center gap-2 border-b px-4 py-3">
        <ChartNoAxesColumn
          className="text-accent-blue size-4"
          aria-hidden="true"
        />
        <h2 id="project-burn-title" className="text-sm font-semibold">
          {title}
        </h2>
      </div>
      {!projectId ? (
        <p className="text-muted-foreground p-4 text-sm">
          {canManage
            ? "Choose a project to see its time budget and hours logged."
            : "Choose a project to see your unbilled time."}
        </p>
      ) : query.isError ? (
        <TimeLoadError
          message={
            canManage
              ? "The project time budget could not be loaded."
              : "Your unbilled time could not be loaded."
          }
          onRetry={() => void query.refetch()}
        />
      ) : !burn ? (
        <div
          role="status"
          aria-label={`Loading ${title.toLowerCase()}`}
          className="grid gap-3 p-4"
        >
          <Skeleton className="h-5 w-2/3 motion-reduce:animate-none" />
          <Skeleton className="h-2 w-full motion-reduce:animate-none" />
          <Skeleton className="h-14 w-full motion-reduce:animate-none" />
        </div>
      ) : (
        <div className="grid gap-4 p-4">
          <div>
            <p className="text-muted-foreground text-sm break-words">
              {burn.projectName}
            </p>
            {!canManage ? (
              <p className="mt-1 text-xl font-semibold tabular-nums">
                {showMinutes(burn.loggedMinutes)}
              </p>
            ) : budget === null ? (
              <>
                <p className="mt-1 text-xl font-semibold tabular-nums">
                  {showMinutes(burn.loggedMinutes)} logged
                </p>
                <p className="text-muted-foreground mt-2 text-sm">
                  Set a time budget to track how much of it is used.
                </p>
              </>
            ) : (
              <>
                <p className="mt-1 text-xl font-semibold tabular-nums">
                  {showMinutes(burn.loggedMinutes)}{" "}
                  <span className="text-muted-foreground text-sm font-normal">
                    of {showMinutes(budget)}
                  </span>
                </p>
                <progress
                  className="bg-muted [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-primary [&::-moz-progress-bar]:bg-primary data-[over=true]:[&::-webkit-progress-value]:bg-destructive data-[over=true]:[&::-moz-progress-bar]:bg-destructive mt-2 block h-2 w-full overflow-hidden rounded-full"
                  data-over={over > 0}
                  aria-label="Time budget used"
                  aria-valuetext={`${showMinutes(burn.loggedMinutes)} of ${showMinutes(budget)}`}
                  max={budget || 1}
                  value={
                    budget === 0
                      ? Number(burn.loggedMinutes > 0)
                      : Math.min(burn.loggedMinutes, budget)
                  }
                />
                {over > 0 && (
                  <p className="text-destructive mt-2 text-xs tabular-nums">
                    {showMinutes(over)} over budget
                  </p>
                )}
              </>
            )}
          </div>
          <dl className="border-border grid gap-2 border-t pt-3 text-sm tabular-nums">
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Billable time</dt>
              <dd>{showMinutes(burn.billableMinutes)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Non-billable time</dt>
              <dd>{showMinutes(burn.nonBillableMinutes)}</dd>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <dt className="text-muted-foreground">Unbilled</dt>
              <dd className="text-right">
                {burn.unbilledByCurrency.length
                  ? burn.unbilledByCurrency.map(({ currency, amountCents }) => (
                      <span key={currency} className="block">
                        {showMoney(amountCents, currency)}
                      </span>
                    ))
                  : "—"}
              </dd>
            </div>
          </dl>
          {canManage &&
            (editing ? (
              <form className="grid gap-2" onSubmit={submit}>
                <label className="grid gap-1.5 text-sm font-medium">
                  Budget in minutes
                  <Input
                    type="number"
                    name="minutes"
                    min={0}
                    max={MAX_DB_INTEGER}
                    step={1}
                    className="tabular-nums"
                    defaultValue={budget ?? ""}
                  />
                </label>
                <p className="text-muted-foreground text-xs">
                  Leave blank to clear the budget.
                </p>
                {updateBudget.error && (
                  <p role="alert" className="text-destructive text-sm">
                    {updateBudget.error.message}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="submit"
                    size="sm"
                    disabled={updateBudget.isPending}
                  >
                    {updateBudget.isPending ? "Saving…" : "Save budget"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={updateBudget.isPending}
                    onClick={() => {
                      updateBudget.reset();
                      setEditing(false);
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            ) : (
              <Button
                variant="outline"
                size="sm"
                className="justify-self-start"
                onClick={() => setEditing(true)}
              >
                {budget === null ? "Set budget" : "Edit budget"}
              </Button>
            ))}
        </div>
      )}
    </aside>
  );
}
