"use client";

import { useState } from "react";
import { keepPreviousData } from "@tanstack/react-query";
import { MessageSquareText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { QueryError } from "@/components/global/QueryError";
import { trpc } from "@/trpc/client";

const pageSize = 10;
const lastPage = 1000;
const pageButtonClass =
  "aria-disabled:cursor-default aria-disabled:opacity-50 aria-disabled:hover:border-input aria-disabled:hover:bg-card motion-safe:aria-disabled:active:scale-100";
const dateFormat = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeZone: "UTC",
});

export function CsatPulseCard({
  workspace,
}: {
  workspace: { orgId: string; userId: string };
}) {
  const [page, setPage] = useState(1);
  const query = trpc.csat.getPulseSummary.useQuery(
    { page, pageSize, workspace },
    { placeholderData: keepPreviousData },
  );

  if (query.isPending) {
    return (
      <div
        role="status"
        className="border-border bg-card space-y-4 rounded-xl border p-4 shadow-(--shadow-panel) sm:p-6"
      >
        <span className="sr-only">Loading survey responses</span>
        <Skeleton className="h-16 w-full max-w-64 motion-reduce:animate-none" />
        <Skeleton className="h-40 w-full motion-reduce:animate-none" />
        <Skeleton className="h-20 w-full motion-reduce:animate-none" />
      </div>
    );
  }

  if (query.isError || !query.data) {
    return (
      <div className="border-border bg-card rounded-xl border p-4 shadow-(--shadow-panel)">
        <QueryError
          message="Unable to load survey responses."
          onRetry={() => void query.refetch()}
          isRetrying={query.isFetching}
        />
      </div>
    );
  }

  const {
    averageScore,
    responseCount,
    distribution,
    buckets,
    recentResponses,
    hasMore,
  } = query.data;
  const canGoBack = page > 1 && !query.isPlaceholderData;
  const canGoForward = hasMore && page < lastPage && !query.isPlaceholderData;
  if (averageScore === null) {
    return (
      <section className="border-border bg-card space-y-2 rounded-xl border p-5 shadow-(--shadow-panel)">
        <span className="bg-accent-blue-soft text-link inline-flex rounded-lg p-2.5">
          <MessageSquareText aria-hidden="true" className="size-5" />
        </span>
        <h2 className="font-semibold">No survey responses yet</h2>
        <p className="text-muted-foreground text-sm">
          Responses appear here after clients submit feedback on completed
          projects.
        </p>
      </section>
    );
  }

  return (
    <div className="border-border bg-card divide-border divide-y overflow-hidden rounded-xl border shadow-(--shadow-panel)">
      <section aria-labelledby="pulse-summary" className="space-y-5 p-4 sm:p-6">
        <h2 id="pulse-summary" className="text-base font-semibold">
          Survey summary
        </h2>
        <div className="grid gap-5 sm:grid-cols-2">
          <dl className="bg-muted/50 grid grid-cols-2 content-start gap-3 rounded-lg border p-3">
            <div>
              <dt className="text-muted-foreground text-sm">Average rating</dt>
              <dd className="text-2xl font-semibold tabular-nums">
                {averageScore.toFixed(1)}{" "}
                <span className="text-muted-foreground text-sm font-normal">
                  / 5
                </span>
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground text-sm">Responses</dt>
              <dd className="text-2xl font-semibold tabular-nums">
                {responseCount.toLocaleString("en")}
              </dd>
            </div>
          </dl>
          <dl aria-label="Rating distribution" className="space-y-2">
            {distribution.map(({ score, count }) => (
              <div
                key={score}
                className="grid grid-cols-[2.75rem_minmax(0,1fr)_3rem] items-center gap-2 text-sm tabular-nums"
              >
                <dt>{score} of 5</dt>
                <dd aria-hidden="true" className="bg-muted h-2 rounded-full">
                  <div
                    className={`h-full rounded-full ${score === 5 ? "bg-accent-blue" : "bg-control"}`}
                    style={{ width: `${(count / responseCount) * 100}%` }}
                  />
                </dd>
                <dd className="text-right">{count.toLocaleString("en")}</dd>
              </div>
            ))}
          </dl>
        </div>
        <dl className="border-border grid grid-cols-3 gap-2 border-t pt-4 text-xs sm:text-sm">
          <div>
            <dt className="text-muted-foreground">Detractors (1–2)</dt>
            <dd className="font-medium tabular-nums">
              {buckets.detractors.toLocaleString("en")}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Passives (3)</dt>
            <dd className="font-medium tabular-nums">
              {buckets.passives.toLocaleString("en")}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Promoters (4–5)</dt>
            <dd className="font-medium tabular-nums">
              {buckets.promoters.toLocaleString("en")}
            </dd>
          </div>
        </dl>
      </section>
      <section
        aria-labelledby="pulse-recent"
        aria-busy={query.isPlaceholderData}
        className="p-4 sm:p-6"
      >
        <h2 id="pulse-recent" className="text-base font-semibold">
          Recent responses
        </h2>
        {recentResponses.length === 0 && (
          <p className="text-muted-foreground mt-2 text-sm">
            No responses on this page.
          </p>
        )}
        <ul className="divide-border mt-2 divide-y">
          {recentResponses.map((response) => (
            <li key={response.id} className="space-y-2 py-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium [overflow-wrap:anywhere]">
                    {response.projectLabel ?? "Project"}
                  </p>
                  <p className="text-muted-foreground text-xs [overflow-wrap:anywhere]">
                    {response.clientLabel ?? "Client"}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1 text-right tabular-nums">
                  <p className="bg-muted inline-flex rounded-full px-2 py-0.5 text-xs font-medium">
                    {response.score} / 5
                  </p>
                  <time
                    className="text-muted-foreground text-xs"
                    dateTime={response.submittedAt.toISOString()}
                  >
                    {dateFormat.format(response.submittedAt)}
                  </time>
                </div>
              </div>
              {response.comment && (
                <p className="text-sm [overflow-wrap:anywhere] whitespace-pre-wrap">
                  {response.comment}
                </p>
              )}
            </li>
          ))}
        </ul>
        {(page > 1 || hasMore) && (
          <nav
            aria-label="Response pages"
            className="mt-3 flex items-center justify-between gap-2"
          >
            <Button
              type="button"
              variant="outline"
              className={pageButtonClass}
              aria-disabled={!canGoBack}
              onClick={() => {
                if (canGoBack) setPage(page - 1);
              }}
            >
              Previous
            </Button>
            <span
              aria-live="polite"
              className="text-muted-foreground text-sm tabular-nums"
            >
              {query.isPlaceholderData ? "Loading page…" : `Page ${page}`}
            </span>
            <Button
              type="button"
              variant="outline"
              className={pageButtonClass}
              aria-disabled={!canGoForward}
              onClick={() => {
                if (canGoForward) setPage(page + 1);
              }}
            >
              Next
            </Button>
          </nav>
        )}
      </section>
    </div>
  );
}
