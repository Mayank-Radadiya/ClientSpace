"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { trpc } from "@/lib/trpc/client";
import type { DigestItem } from "../server/drafts";
import { digestStatus, type DigestPeriod } from "../schemas";
import { DigestDates } from "./DigestContent";
import { DigestEditor } from "./DigestEditor";
import { DigestGenerationForm } from "./DigestGenerationForm";

const selectClass =
  "border-input bg-background text-foreground focus-visible:ring-ring/50 h-9 min-w-0 rounded-md border px-2 text-sm outline-none focus-visible:ring-[3px]";

export function AgencyDigests({
  scope,
  period,
  canPublish,
}: {
  scope: string;
  period: DigestPeriod;
  canPublish: boolean;
}) {
  const [status, setStatus] = useState<DigestItem["status"] | undefined>();
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string>();
  const list = trpc.statusDigests.listTeam.useQuery({ scope, page, status });
  const detail = trpc.statusDigests.listTeam.useQuery(
    { scope, digestId: selected },
    { enabled: Boolean(selected) },
  );
  const utils = trpc.useUtils();
  const refresh = () => {
    void utils.statusDigests.listTeam.invalidate();
  };
  const digest = detail.data?.items[0];

  return (
    <section
      aria-labelledby="agency-digests"
      className="mx-auto w-full max-w-7xl min-w-0 space-y-5 px-4 py-5 sm:px-6"
    >
      <header>
        <h1
          id="agency-digests"
          className="text-2xl font-semibold tracking-tight"
        >
          Status digests
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Review weekly project updates before sharing with clients.
        </p>
      </header>
      <DigestGenerationForm
        scope={scope}
        period={period}
        openDigest={(result) => {
          setStatus(result.status);
          setPage(1);
          setSelected(result.id);
          refresh();
        }}
      />
      <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(17rem,1fr)_minmax(0,2fr)]">
        <section
          aria-label="Digest queue"
          className="bg-card h-fit min-w-0 rounded-lg border"
        >
          <label className="flex min-w-0 items-center justify-between gap-3 border-b p-3 text-sm font-medium">
            Status
            <select
              className={selectClass}
              value={status ?? "all"}
              onChange={(event) => {
                setStatus(digestStatus.safeParse(event.target.value).data);
                setPage(1);
              }}
            >
              <option value="all">All digests</option>
              <option value="draft">Drafts</option>
              <option value="sent">Sent</option>
            </select>
          </label>
          {list.isPending && (
            <div
              role="status"
              aria-label="Loading digest queue"
              className="space-y-3 p-4"
            >
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          )}
          {list.isError && (
            <div className="space-y-2 p-4">
              <p role="alert" className="text-destructive text-sm">
                Could not load digests.
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void list.refetch()}
              >
                Retry
              </Button>
            </div>
          )}
          {list.isSuccess && !list.data.items.length && (
            <p className="text-muted-foreground p-4 text-sm">
              {status === "sent"
                ? "No digests have been sent yet."
                : "No drafts here yet. Choose a project to generate one."}
            </p>
          )}
          {list.data?.items.length ? (
            <ul className="divide-y" aria-label="Digests">
              {list.data.items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    aria-pressed={selected === item.id}
                    onClick={() => setSelected(item.id)}
                    className="hover:bg-muted aria-pressed:bg-muted focus-visible:ring-ring flex w-full min-w-0 items-center justify-between gap-3 p-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset"
                  >
                    <span className="grid min-w-0 gap-1">
                      <span className="truncate text-sm font-medium">
                        {item.projectName}
                      </span>
                      <DigestDates {...item} />
                    </span>
                    <span className="text-muted-foreground shrink-0 text-xs">
                      {item.status === "draft" ? "Draft" : "Sent"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {(page > 1 || list.data?.hasNextPage) && (
            <div className="flex items-center justify-between gap-2 border-t p-3">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={page === 1}
                onClick={() => setPage(page - 1)}
              >
                Previous
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!list.data?.hasNextPage}
                onClick={() => setPage(page + 1)}
              >
                Next
              </Button>
            </div>
          )}
        </section>
        {selected && detail.isPending && (
          <div
            role="status"
            aria-label="Loading digest"
            className="space-y-3 rounded-lg border p-5"
          >
            <Skeleton className="h-6 w-1/2" />
            <Skeleton className="h-24 w-full" />
          </div>
        )}
        {selected && detail.isError && (
          <div className="space-y-2 rounded-lg border p-5">
            <p role="alert" className="text-destructive text-sm">
              Could not open this digest.
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={() => void detail.refetch()}
            >
              Retry
            </Button>
          </div>
        )}
        {selected && detail.isSuccess && !digest && (
          <p role="status" className="text-muted-foreground text-sm">
            This digest is no longer available.
          </p>
        )}
        {digest && (
          <DigestEditor
            key={`${digest.id}:${digest.revision}`}
            digest={digest}
            scope={scope}
            canPublish={canPublish}
            refresh={refresh}
          />
        )}
      </div>
    </section>
  );
}
