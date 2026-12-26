"use client";

import Link from "next/link";
import { useRef } from "react";
import { ArrowUpRight, Check, Circle, Minus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { trpc, type RouterOutputs } from "@/lib/trpc/client";
import { actionUrl, type WorkspaceView } from "../schemas";

type Item = RouterOutputs["projectTemplates"]["myChecklist"]["items"][number];
const statuses = {
  pending: { label: "Pending", Icon: Circle },
  completed: { label: "Complete", Icon: Check },
  skipped: { label: "Skipped", Icon: Minus },
};

export function OnboardingChecklist({ view }: { view: WorkspaceView }) {
  const completing = useRef(new Set<string>());
  const utils = trpc.useUtils();
  const query = trpc.projectTemplates.myChecklist.useInfiniteQuery(
    { view },
    {
      staleTime: 0,
      refetchOnMount: true,
      getNextPageParam: (page) => page.nextCursor,
    },
  );
  const complete = trpc.projectTemplates.completeChecklistItem.useMutation({
    onSuccess: async () => {
      await utils.projectTemplates.myChecklist.invalidate();
      toast.success("Checklist item completed.");
    },
    onError: () => {
      void utils.projectTemplates.myChecklist.invalidate();
    },
  });

  async function markComplete(id: string) {
    const pending = completing.current;
    if (pending.has(id)) return;
    pending.add(id);
    try {
      await complete.mutateAsync({ id });
    } catch {
      // The mutation renders the error alongside the current step.
    } finally {
      pending.delete(id);
    }
  }

  const projects = new Map<string, { name: string; items: Item[] }>();
  const accessLost =
    query.error?.data?.code === "UNAUTHORIZED" ||
    query.error?.data?.code === "FORBIDDEN";
  for (const page of accessLost ? [] : (query.data?.pages ?? [])) {
    for (const item of page.items) {
      const project = projects.get(item.projectId);
      if (project) project.items.push(item);
      else
        projects.set(item.projectId, { name: item.projectName, items: [item] });
    }
  }

  const firstPage = query.data?.pages[0];
  const requiredTotal = firstPage?.requiredTotal ?? 0;
  const requiredCompleted = firstPage?.requiredCompleted ?? 0;
  const allDone = requiredTotal > 0 && requiredCompleted === requiredTotal;
  const hasProjects = projects.size > 0;

  return (
    <section
      className="mx-auto w-full max-w-4xl space-y-6"
      aria-labelledby="onboarding-title"
    >
      <header>
        <h1
          id="onboarding-title"
          className="text-2xl font-semibold tracking-tight sm:text-[28px]"
        >
          Onboarding checklist
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Complete the steps your team has set up for each project.
        </p>
      </header>

      {query.isPending && (
        <div
          role="status"
          className="bg-card space-y-2 rounded-xl border p-4 sm:p-5"
        >
          <span className="sr-only">Loading checklist</span>
          <div
            aria-hidden="true"
            className="bg-muted h-4 w-40 rounded motion-safe:animate-pulse"
          />
          <div
            aria-hidden="true"
            className="bg-muted h-2 w-full rounded motion-safe:animate-pulse"
          />
          <div
            aria-hidden="true"
            className="bg-muted mt-6 h-24 rounded motion-safe:animate-pulse"
          />
        </div>
      )}
      {query.isError && !hasProjects && (
        <div
          role="alert"
          className="bg-card flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 text-sm sm:p-5"
        >
          <p>
            {accessLost
              ? "Your workspace changed. Reload this page."
              : "Could not load your checklist."}
          </p>
          <Button
            variant="outline"
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            Try again
          </Button>
        </div>
      )}
      {!query.isPending && !query.isError && !hasProjects && (
        <div className="bg-card space-y-3 rounded-xl border p-4 sm:p-5">
          <h2 className="text-base font-semibold">No onboarding steps yet</h2>
          <p className="text-muted-foreground text-sm">
            Your steps will appear when your team sets up a checklist.
          </p>
          <Button asChild variant="outline">
            <Link href="/portal/messages">Message your team</Link>
          </Button>
        </div>
      )}

      {hasProjects && (
        <>
          <div className="bg-card space-y-2 rounded-xl border px-4 py-4 sm:px-5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 text-sm">
              <h2 className="font-semibold">Required steps</h2>
              <p
                aria-live="polite"
                className="text-muted-foreground tabular-nums"
              >
                {allDone
                  ? "All required steps complete"
                  : requiredTotal
                    ? `${requiredCompleted} of ${requiredTotal} required steps complete`
                    : "No required steps"}
              </p>
            </div>
            {requiredTotal > 0 && (
              <div
                role="progressbar"
                aria-label="Required steps completed"
                aria-valuenow={requiredCompleted}
                aria-valuemax={requiredTotal}
                className="bg-muted h-2 overflow-hidden rounded-full"
              >
                <div
                  className="portal-accent-fill h-full rounded-full"
                  style={{
                    width: `${(requiredCompleted / requiredTotal) * 100}%`,
                  }}
                />
              </div>
            )}
          </div>

          {[...projects.entries()]
            .sort(([, left], [, right]) => left.name.localeCompare(right.name))
            .map(([id, project]) => (
              <section
                key={id}
                aria-labelledby={`onboarding-${id}`}
                className="bg-card min-w-0 rounded-xl border"
              >
                <h2
                  id={`onboarding-${id}`}
                  className="border-border border-b px-4 py-3 text-base font-semibold wrap-break-word sm:px-5"
                >
                  {project.name}
                </h2>
                <ol className="divide-border divide-y">
                  {project.items
                    .sort(
                      (left, right) =>
                        left.sortOrder - right.sortOrder ||
                        left.id.localeCompare(right.id),
                    )
                    .map((item) => {
                      const path = actionUrl.safeParse(item.actionUrl).data;
                      const { label, Icon } = statuses[item.status];
                      const saving =
                        complete.isPending &&
                        complete.variables?.id === item.id;
                      const failed =
                        complete.isError && complete.variables?.id === item.id;
                      return (
                        <li
                          key={item.id}
                          className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 px-4 py-4 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-start sm:px-5"
                        >
                          <span className="bg-muted text-foreground flex size-8 items-center justify-center rounded-full">
                            <Icon aria-hidden="true" className="size-4" />
                          </span>
                          <div className="space-y-1 text-sm wrap-break-word">
                            <h3 className="font-medium">{item.title}</h3>
                            <p className="text-muted-foreground text-xs">
                              {label} ·{" "}
                              {item.required ? "Required" : "Optional"}
                            </p>
                            {item.description && (
                              <p className="text-muted-foreground whitespace-pre-line">
                                {item.description}
                              </p>
                            )}
                            {path && (
                              <Link
                                href={path}
                                className="portal-accent-ring inline-flex items-center gap-1 rounded-sm py-1 font-medium underline underline-offset-4"
                              >
                                Open step{" "}
                                <span className="sr-only">
                                  for {item.title}
                                </span>
                                <ArrowUpRight
                                  aria-hidden="true"
                                  className="size-3.5"
                                />
                              </Link>
                            )}
                            {failed && (
                              <p role="alert" className="text-destructive">
                                {complete.error.message}
                              </p>
                            )}
                          </div>
                          {item.status === "pending" && (
                            <Button
                              variant="outline"
                              className="portal-accent-ring col-start-2 justify-self-start sm:col-start-3"
                              disabled={complete.isPending}
                              aria-label={`Mark complete: ${item.title}`}
                              onClick={() => void markComplete(item.id)}
                            >
                              {saving ? "Marking complete…" : "Mark complete"}
                            </Button>
                          )}
                        </li>
                      );
                    })}
                </ol>
              </section>
            ))}
          {query.isError && (
            <p role="alert" className="text-destructive text-sm">
              Could not refresh your checklist.
            </p>
          )}
          {query.hasNextPage && (
            <Button
              variant="outline"
              disabled={query.isFetching}
              onClick={() => void query.fetchNextPage()}
            >
              {query.isFetchingNextPage
                ? "Loading steps…"
                : query.isFetchNextPageError
                  ? "Try again"
                  : "Load more steps"}
            </Button>
          )}
          {query.isRefetchError && !query.isFetchNextPageError && (
            <Button
              variant="outline"
              disabled={query.isFetching}
              onClick={() => void query.refetch()}
            >
              Try again
            </Button>
          )}
        </>
      )}
    </section>
  );
}
