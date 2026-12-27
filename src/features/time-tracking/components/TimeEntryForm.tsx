"use client";

import { useDeferredValue, useId, useState, type FormEvent } from "react";
import { format } from "date-fns";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { trpc } from "@/trpc/client";
import {
  logEntryInput,
  MAX_DB_INTEGER,
  MAX_TIME_DESCRIPTION_LENGTH,
} from "../schemas";
import type { TimeEntry } from "./TimeEntries";

export const selectClass =
  "border-control bg-background w-full min-w-0 rounded-md border px-2.5 py-2 text-sm enabled:hover:border-accent-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60 pointer-coarse:min-h-11";

type ProjectOption = { id: string; name: string };

export function TimeProjectPicker({
  value,
  onChange,
  allProjects = false,
  scope,
}: {
  value: ProjectOption | null;
  onChange: (project: ProjectOption | null) => void;
  allProjects?: boolean;
  scope: string;
}) {
  const id = useId();
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const query = trpc.timeTracking.listProjects.useQuery({
    scope,
    search: deferredSearch,
  });
  const options = query.data?.projects ?? [];
  const pinned =
    value && !options.some((option) => option.id === value.id) ? value : null;
  const showSearch = Boolean(search || query.data?.hasMore);

  return (
    <div className="grid min-w-0 gap-1.5">
      <label htmlFor={id} className="text-xs font-medium">
        Project
      </label>
      {showSearch && (
        <Input
          type="search"
          aria-label="Find a project"
          placeholder="Find a project"
          className="pointer-coarse:[&_input]:min-h-11"
          maxLength={100}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      )}
      <select
        id={id}
        className={selectClass}
        value={value?.id ?? ""}
        disabled={query.isPending && !value}
        required={!allProjects}
        onChange={(event) =>
          onChange(
            options.find((option) => option.id === event.target.value) ?? null,
          )
        }
      >
        <option value="">
          {query.isPending
            ? "Loading projects…"
            : allProjects
              ? "All projects"
              : "Choose a project"}
        </option>
        {pinned && <option value={pinned.id}>{pinned.name}</option>}
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.name}
          </option>
        ))}
      </select>
      {query.isError && (
        <div className="flex flex-wrap items-center gap-2 text-sm" role="alert">
          <span>Projects could not be loaded.</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void query.refetch()}
          >
            Retry
          </Button>
        </div>
      )}
      {!query.isPending &&
        !query.isError &&
        options.length === 0 &&
        !pinned && (
          <p className="text-muted-foreground text-sm">
            {search ? "No matching projects." : "No projects available."}
          </p>
        )}
    </div>
  );
}

export function TimeEntryForm({
  entry,
  project,
  scope,
  onClose,
  onSaved,
}: {
  entry?: TimeEntry;
  project: ProjectOption | null;
  scope: string;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const [selectedProject, setProject] = useState<ProjectOption | null>(
    entry ? { id: entry.projectId, name: entry.projectName } : project,
  );
  const [milestoneId, setMilestoneId] = useState(entry?.milestoneId ?? "");
  const [error, setError] = useState("");
  const query = trpc.timeTracking.getProjectBurn.useQuery(
    { scope, projectId: selectedProject?.id ?? "" },
    { enabled: Boolean(selectedProject) },
  );
  const options = {
    onSuccess: (saved: { id: string }) => {
      toast.success(entry ? "Time entry updated." : "Time logged.");
      onSaved(saved.id);
    },
    onError: (failure: { message: string }) => setError(failure.message),
  };
  const logEntry = trpc.timeTracking.logEntry.useMutation(options);
  const updateEntry = trpc.timeTracking.updateEntry.useMutation(options);
  const saving = logEntry.isPending || updateEntry.isPending;
  const milestones = query.data?.milestones ?? [];

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const data = new FormData(event.currentTarget);
    const parsed = logEntryInput.safeParse({
      projectId: selectedProject?.id,
      milestoneId: milestoneId || null,
      entryDate: data.get("entryDate"),
      description: data.get("description"),
      durationMinutes: Number(data.get("durationMinutes")),
      hourlyRateCents: Math.round(Number(data.get("hourlyRate")) * 100),
      currency: String(data.get("currency")).trim().toUpperCase(),
      billable: data.get("billable") === "on",
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the entry fields.");
      return;
    }
    setError("");
    if (entry) updateEntry.mutate({ id: entry.id, ...parsed.data });
    else logEntry.mutate(parsed.data);
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) onClose();
      }}
    >
      <DialogContent
        className="pointer-coarse:[&_button]:min-h-11 pointer-coarse:[&_button]:min-w-11 pointer-coarse:[&_input:not([type=checkbox])]:min-h-11"
        showCloseButton={!saving}
      >
        <DialogHeader>
          <DialogTitle className="font-[inherit]">
            {entry ? "Edit time entry" : "Log time"}
          </DialogTitle>
          <DialogDescription>
            Record the work date, duration and billing rate.
          </DialogDescription>
        </DialogHeader>
        <form
          id="time-entry-form"
          onSubmit={submit}
          className="flex min-h-0 flex-col"
        >
          <DialogPanel className="grid gap-4">
            <TimeProjectPicker
              scope={scope}
              value={selectedProject}
              onChange={(next) => {
                setProject(next);
                setMilestoneId("");
              }}
            />
            {selectedProject && (
              <label className="grid min-w-0 gap-1.5 text-xs font-medium">
                Milestone (optional)
                <select
                  disabled={query.isPending}
                  className={selectClass}
                  value={milestoneId}
                  onChange={(event) => setMilestoneId(event.target.value)}
                >
                  <option value="">No milestone</option>
                  {entry?.milestoneId &&
                    milestoneId === entry.milestoneId &&
                    !milestones.some(({ id }) => id === entry.milestoneId) && (
                      <option value={entry.milestoneId}>
                        {entry.milestoneName ?? "Current milestone"}
                      </option>
                    )}
                  {milestones.map(({ id, name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
                {query.isError && (
                  <span className="text-destructive" role="alert">
                    Milestones could not be loaded.{" "}
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => void query.refetch()}
                    >
                      Retry
                    </Button>
                  </span>
                )}
              </label>
            )}
            <label className="grid min-w-0 gap-1.5 text-xs font-medium">
              Description
              <Input
                name="description"
                required
                maxLength={MAX_TIME_DESCRIPTION_LENGTH}
                defaultValue={entry?.description}
              />
            </label>
            <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2">
              <label className="grid min-w-0 gap-1.5 text-xs font-medium">
                Work date
                <Input
                  name="entryDate"
                  type="date"
                  required
                  className="[&_input]:tabular-nums pointer-coarse:[&_input]:min-h-11"
                  defaultValue={
                    entry?.entryDate ?? format(new Date(), "yyyy-MM-dd")
                  }
                />
              </label>
              <label className="grid min-w-0 gap-1.5 text-xs font-medium">
                Minutes
                <Input
                  name="durationMinutes"
                  type="number"
                  inputMode="numeric"
                  required
                  min={1}
                  max={1440}
                  step={1}
                  className="[&_input]:tabular-nums pointer-coarse:[&_input]:min-h-11"
                  defaultValue={entry?.durationMinutes}
                />
              </label>
              <label className="grid min-w-0 gap-1.5 text-xs font-medium">
                Hourly rate
                <Input
                  name="hourlyRate"
                  type="number"
                  inputMode="decimal"
                  required
                  min={0}
                  max={MAX_DB_INTEGER / 100}
                  step={0.01}
                  className="[&_input]:tabular-nums pointer-coarse:[&_input]:min-h-11"
                  defaultValue={(entry?.hourlyRateCents ?? 0) / 100}
                />
              </label>
              <label className="grid min-w-0 gap-1.5 text-xs font-medium">
                Currency
                <Input
                  name="currency"
                  required
                  minLength={3}
                  maxLength={3}
                  className="uppercase"
                  defaultValue={entry?.currency ?? "USD"}
                />
              </label>
            </div>
            <label className="flex items-center gap-2 text-sm font-medium">
              <input
                className="accent-primary size-4"
                type="checkbox"
                name="billable"
                defaultChecked={entry?.billable ?? true}
              />
              Billable
            </label>
            {error && (
              <p className="text-destructive text-sm" role="alert">
                {error}
              </p>
            )}
          </DialogPanel>
        </form>
        <DialogFooter>
          <DialogClose
            disabled={saving}
            render={
              <Button type="button" variant="outline">
                Cancel
              </Button>
            }
          />
          <Button
            form="time-entry-form"
            type="submit"
            disabled={saving || !selectedProject}
          >
            {saving ? "Saving…" : entry ? "Save changes" : "Log time"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
