"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { trpc } from "@/lib/trpc/client";
import { DigestContent, DigestDates } from "./DigestContent";

export function ClientDigests({
  scope,
  initialDigest,
}: {
  scope: string;
  initialDigest?: string;
}) {
  const [digestId, setDigestId] = useState(initialDigest);
  const [page, setPage] = useState(1);
  const query = trpc.statusDigests.listPortal.useQuery({
    scope,
    digestId,
    page,
  });

  return (
    <section
      aria-labelledby="portal-digests"
      className="w-full max-w-4xl min-w-0 space-y-5"
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1
          id="portal-digests"
          className="text-2xl font-semibold tracking-tight"
        >
          Project status digests
        </h1>
        {digestId && (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setDigestId(undefined);
              setPage(1);
            }}
          >
            View all digests
          </Button>
        )}
      </header>
      {query.isPending && (
        <div
          role="status"
          aria-label="Loading status digests"
          className="space-y-4 rounded-lg border p-5"
        >
          <Skeleton className="h-6 w-1/2" />
          <Skeleton className="h-24 w-full" />
        </div>
      )}
      {query.isError && (
        <div className="space-y-3 rounded-lg border p-5">
          <p role="alert" className="text-destructive text-sm">
            Could not load your status digests.
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() => void query.refetch()}
          >
            Retry
          </Button>
        </div>
      )}
      {query.isSuccess && !query.data.items.length && (
        <p
          role="status"
          className="text-muted-foreground rounded-lg border p-5 text-sm"
        >
          {digestId
            ? "This digest is unavailable in your workspace."
            : "Your project team hasn’t shared a status digest yet."}
        </p>
      )}
      {query.data?.items.length ? (
        <div className="bg-card divide-y rounded-lg border">
          {query.data.items.map((digest) => (
            <article key={digest.id} className="min-w-0 space-y-4 p-4 sm:p-5">
              <header>
                <h2 className="text-lg font-semibold wrap-anywhere">
                  {digest.projectName}
                </h2>
                <DigestDates {...digest} />
              </header>
              <DigestContent {...digest} />
            </article>
          ))}
        </div>
      ) : null}
      {(page > 1 || query.data?.hasNextPage) && (
        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page === 1}
            onClick={() => setPage(page - 1)}
          >
            Previous
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!query.data?.hasNextPage}
            onClick={() => setPage(page + 1)}
          >
            Next
          </Button>
        </div>
      )}
    </section>
  );
}
