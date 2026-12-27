"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { trpc } from "@/trpc/client";
import { MAX_INVOICE_LINE_ITEMS } from "@/features/invoices/schemas";
import { ProjectBurn } from "./ProjectBurn";
import {
  InvoiceSelection,
  showMinutes,
  showMoney,
  TimeEntryRows,
  type TimeEntry,
} from "./TimeEntries";
import { selectClass, TimeEntryForm, TimeProjectPicker } from "./TimeEntryForm";

const pageSize = 25;
const defaultFilters = {
  milestone: "",
  billed: "",
  billable: "",
  from: "",
  to: "",
};

function filterBoolean(value: string) {
  return value ? value === "yes" : undefined;
}

export function TimeWorkspace({
  initialProjectId,
  canManage,
  scope,
}: {
  initialProjectId?: string;
  canManage: boolean;
  scope: string;
}) {
  const router = useRouter();
  const utils = trpc.useUtils();
  const [project, setProject] = useState(
    initialProjectId
      ? { id: initialProjectId, name: "Selected project" }
      : null,
  );
  const [filters, setFilters] = useState(defaultFilters);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<TimeEntry[]>([]);
  const [editor, setEditor] = useState<"new" | TimeEntry | null>(null);
  const [deleting, setDeleting] = useState<TimeEntry | null>(null);
  const invalidRange = Boolean(
    filters.from && filters.to && filters.from > filters.to,
  );
  const hasFilters = Boolean(project || Object.values(filters).some(Boolean));

  const query = trpc.timeTracking.listEntries.useQuery(
    {
      scope,
      projectId: project?.id,
      milestoneId: filters.milestone || undefined,
      billed: filterBoolean(filters.billed),
      billable: filterBoolean(filters.billable),
      from: filters.from || undefined,
      to: filters.to || undefined,
      page,
      pageSize,
    },
    { enabled: !invalidRange, refetchOnMount: "always" },
  );
  const projectQuery = trpc.timeTracking.getProjectBurn.useQuery(
    { scope, projectId: project?.id ?? "" },
    { enabled: Boolean(project) },
  );
  const selectedProject = project && {
    ...project,
    name: projectQuery.data?.projectName ?? project.name,
  };

  function refreshEntries() {
    void utils.timeTracking.listEntries.invalidate({ scope });
    void utils.timeTracking.getProjectBurn.invalidate({ scope });
  }

  const convert = trpc.timeTracking.convertToInvoice.useMutation({
    onSuccess: ({ id }) => {
      setSelected([]);
      refreshEntries();
      void utils.invoices.list.invalidate();
      toast.success("Draft invoice created.");
      router.push(`/invoices/${id}/edit`);
    },
    onError: (error, { entryIds }) => {
      if (error.data?.code === "CONFLICT" || error.data?.code === "NOT_FOUND") {
        const stale = new Set(entryIds);
        setSelected((items) => items.filter(({ id }) => !stale.has(id)));
        refreshEntries();
      }
    },
  });

  const deleteEntry = trpc.timeTracking.deleteEntry.useMutation({
    onSuccess: ({ id }) => {
      setSelected((items) => items.filter((item) => item.id !== id));
      if (page > 1 && query.data?.entries.length === 1) setPage(page - 1);
      setDeleting(null);
      refreshEntries();
      toast.success("Time entry deleted.");
    },
  });

  function resetSelection() {
    convert.reset();
    setSelected([]);
  }

  function setFilter<Key extends keyof typeof defaultFilters>(
    key: Key,
    value: (typeof defaultFilters)[Key],
  ) {
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(1);
    if (!convert.isPending) resetSelection();
  }

  function changeProject(next: typeof project) {
    setProject(next);
    setFilter("milestone", "");
  }

  function clearFilters() {
    setProject(null);
    setFilters(defaultFilters);
    setPage(1);
    if (!convert.isPending) resetSelection();
  }

  function toggleSelected(entry: TimeEntry) {
    if (convert.isPending || entry.amountCents <= 0) return;
    convert.reset();
    if (selected.some(({ id }) => id === entry.id)) {
      setSelected(selected.filter(({ id }) => id !== entry.id));
      return;
    }
    if (
      selected.filter(
        (item) =>
          item.projectId === entry.projectId &&
          item.currency === entry.currency,
      ).length >= MAX_INVOICE_LINE_ITEMS
    ) {
      toast.error(
        `Select up to ${MAX_INVOICE_LINE_ITEMS} entries per draft invoice.`,
      );
      return;
    }
    setSelected([...selected, entry]);
  }

  const totals = query.data?.totals;
  return (
    <div className="min-w-0 space-y-5 pointer-coarse:[&_button]:min-h-11 pointer-coarse:[&_button]:min-w-11">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-foreground text-2xl font-semibold tracking-tight">
          Time tracking
        </h1>
        <Button onClick={() => setEditor("new")}>
          <Plus /> Log time
        </Button>
      </header>

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(15rem,18rem)]">
        <section
          className="bg-card text-card-foreground @container min-w-0 overflow-hidden rounded-(--radius-panel) border shadow-(--shadow-panel)"
          aria-labelledby="time-entries-title"
        >
          <div className="border-border flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 sm:px-5">
            <h2 id="time-entries-title" className="text-base font-semibold">
              Time entries
            </h2>
            {query.data && (
              <span className="text-muted-foreground text-sm tabular-nums">
                {query.data.totalCount}{" "}
                {query.data.totalCount === 1 ? "entry" : "entries"}
              </span>
            )}
          </div>
          <div className="bg-background grid grid-cols-2 gap-3 border-b p-4 sm:px-5 @min-[680px]:grid-cols-4">
            <div className="col-span-full min-w-0">
              <TimeProjectPicker
                scope={scope}
                value={selectedProject}
                allProjects
                onChange={changeProject}
              />
            </div>
            {project && (
              <label className="col-span-full grid min-w-0 gap-1.5 text-xs font-medium">
                Milestone
                <select
                  className={selectClass}
                  value={filters.milestone}
                  onChange={(event) =>
                    setFilter("milestone", event.target.value)
                  }
                >
                  <option value="">All milestones</option>
                  {projectQuery.data?.milestones.map(({ id, name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="grid min-w-0 gap-1.5 text-xs font-medium">
              Billing status
              <select
                className={selectClass}
                value={filters.billed}
                onChange={(event) => setFilter("billed", event.target.value)}
              >
                <option value="">Any status</option>
                <option value="no">Unbilled</option>
                {canManage && <option value="yes">Invoiced</option>}
              </select>
            </label>
            <label className="grid min-w-0 gap-1.5 text-xs font-medium">
              Billable
              <select
                className={selectClass}
                value={filters.billable}
                onChange={(event) => setFilter("billable", event.target.value)}
              >
                <option value="">All time</option>
                <option value="yes">Billable only</option>
                <option value="no">Non-billable</option>
              </select>
            </label>
            <label className="col-span-2 grid min-w-0 gap-1.5 text-xs font-medium @min-[430px]:col-span-1">
              From
              <Input
                nativeInput
                type="date"
                className="[&_input]:tabular-nums pointer-coarse:[&_input]:min-h-11"
                value={filters.from}
                onChange={(event) => setFilter("from", event.target.value)}
              />
            </label>
            <label className="col-span-2 grid min-w-0 gap-1.5 text-xs font-medium @min-[430px]:col-span-1">
              To
              <Input
                nativeInput
                type="date"
                className="[&_input]:tabular-nums pointer-coarse:[&_input]:min-h-11"
                value={filters.to}
                onChange={(event) => setFilter("to", event.target.value)}
              />
            </label>
            {hasFilters && (
              <Button
                variant="ghost"
                size="sm"
                className="self-end justify-self-start"
                onClick={clearFilters}
              >
                Clear filters
              </Button>
            )}
          </div>
          {invalidRange ? (
            <p role="alert" className="text-destructive p-4 text-sm">
              The end date must be on or after the start date.
            </p>
          ) : (
            <>
              {totals && query.data && query.data.totalCount > 0 && (
                <dl className="bg-muted/45 border-border flex flex-wrap gap-x-5 gap-y-2 border-b px-4 py-3 text-sm tabular-nums sm:px-5">
                  <div>
                    <dt className="text-muted-foreground text-xs">
                      Total time
                    </dt>
                    <dd className="font-medium">
                      {showMinutes(totals.loggedMinutes)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground text-xs">
                      Billable time
                    </dt>
                    <dd className="font-medium">
                      {showMinutes(totals.billableMinutes)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground text-xs">Unbilled</dt>
                    <dd className="font-medium">
                      {totals.unbilledByCurrency.length
                        ? totals.unbilledByCurrency
                            .map(({ amountCents, currency }) =>
                              showMoney(amountCents, currency),
                            )
                            .join(" · ")
                        : "—"}
                    </dd>
                  </div>
                </dl>
              )}
              {query.isPending && (
                <Skeleton className="mx-4 mt-3 h-9 motion-reduce:animate-none" />
              )}
              <TimeEntryRows
                data={query.data}
                isPending={query.isPending}
                error={query.isError ? query.error.message : undefined}
                retry={() => void query.refetch()}
                page={page}
                pageSize={pageSize}
                setPage={setPage}
                hasFilters={hasFilters}
                clearFilters={clearFilters}
                onLog={() => setEditor("new")}
                canBill={canManage}
                selected={selected}
                toggleSelected={toggleSelected}
                onEdit={setEditor}
                onDelete={(entry) => {
                  deleteEntry.reset();
                  setDeleting(entry);
                }}
              />
            </>
          )}
        </section>
        <div className="grid min-w-0 gap-4">
          {convert.error && (
            <p
              className="text-destructive bg-card rounded-lg border p-3 text-sm"
              role="alert"
            >
              {convert.error.message}
            </p>
          )}
          <InvoiceSelection
            selected={selected}
            onClear={resetSelection}
            convert={(projectId, entryIds) =>
              convert.mutate({ projectId, entryIds })
            }
            isPending={convert.isPending}
          />
          <ProjectBurn
            scope={scope}
            key={project?.id}
            projectId={project?.id}
            canManage={canManage}
          />
        </div>
      </div>

      {editor && (
        <TimeEntryForm
          scope={scope}
          entry={editor === "new" ? undefined : editor}
          project={selectedProject}
          onClose={() => setEditor(null)}
          onSaved={(id) => {
            setSelected((items) => items.filter((item) => item.id !== id));
            refreshEntries();
            setEditor(null);
          }}
        />
      )}

      {deleting && (
        <AlertDialog
          open
          onOpenChange={(open) => {
            if (!open && !deleteEntry.isPending) setDeleting(null);
          }}
        >
          <AlertDialogPopup>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete time entry?</AlertDialogTitle>
              <AlertDialogDescription className="break-words">
                {deleting.description} · {showMinutes(deleting.durationMinutes)}
              </AlertDialogDescription>
              {deleteEntry.error && (
                <p role="alert" className="text-destructive text-sm">
                  {deleteEntry.error.message}
                </p>
              )}
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogClose
                disabled={deleteEntry.isPending}
                render={<Button variant="outline">Cancel</Button>}
              />
              <Button
                variant="destructive"
                disabled={deleteEntry.isPending}
                onClick={() => deleteEntry.mutate({ id: deleting.id })}
              >
                {deleteEntry.isPending ? "Deleting…" : "Delete entry"}
              </Button>
            </AlertDialogFooter>
          </AlertDialogPopup>
        </AlertDialog>
      )}
    </div>
  );
}
