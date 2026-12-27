"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FileText } from "lucide-react";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { trpc } from "@/trpc/client";
import type { DigestItem } from "../server/drafts";
import { digestStatus, type DigestPeriod } from "../schemas";
import { DigestDates } from "./DigestContent";
import { DigestEditor } from "./DigestEditor";
import { DigestGenerationForm } from "./DigestGenerationForm";
import { DigestStatus } from "./DigestStatus";
import styles from "./digests.module.css";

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
      className="mx-auto w-full max-w-7xl min-w-0 space-y-5"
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
          className={cn(styles.panel, "h-fit overflow-hidden")}
        >
          <label className="flex min-w-0 items-center justify-between gap-3 border-b px-4 py-3 text-sm font-medium">
            Status
            <select
              className={cn(styles.select, "max-w-36")}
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
              className="divide-y"
            >
              {[1, 2].map((row) => (
                <div
                  key={row}
                  className="flex items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="w-2/3 space-y-2">
                    <Skeleton className="h-4 w-4/5" />
                    <Skeleton className="h-3 w-2/3" />
                  </div>
                  <Skeleton className="h-5 w-12 rounded-full" />
                </div>
              ))}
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
            <div className="space-y-1 px-4 py-5 text-sm" role="status">
              <p className="font-medium">
                {status === "sent"
                  ? "No sent digests"
                  : status === "draft"
                    ? "No drafts"
                    : "No digests yet"}
              </p>
              <p className="text-muted-foreground">
                {status === "sent"
                  ? "Published digests will appear here."
                  : "Choose a project to generate a draft."}
              </p>
            </div>
          )}
          {list.data?.items.length ? (
            <ul className="divide-y" aria-label="Digests">
              {list.data.items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    aria-pressed={selected === item.id}
                    onClick={() => setSelected(item.id)}
                    className="transition-control hover:bg-muted aria-pressed:bg-accent-blue-soft focus-visible:ring-ring aria-pressed:border-s-accent-blue flex w-full min-w-0 items-center justify-between gap-3 border-s-2 border-transparent px-3.5 py-3 text-left focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
                  >
                    <span className="grid min-w-0 gap-1">
                      <span className="truncate text-sm font-medium">
                        {item.projectName}
                      </span>
                      <DigestDates {...item} />
                    </span>
                    <DigestStatus status={item.status} />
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
        {!selected && Boolean(list.data?.items.length) && (
          <div
            className={cn(
              styles.panel,
              "text-muted-foreground flex min-h-40 flex-col items-center justify-center gap-3 p-5 text-center text-sm",
            )}
          >
            <span className="bg-muted text-foreground grid size-10 place-items-center rounded-md border">
              <FileText className="size-4" aria-hidden />
            </span>
            <p>Select a digest to review its contents.</p>
          </div>
        )}
        {selected && detail.isPending && (
          <div
            role="status"
            aria-label="Loading digest"
            className={cn(styles.panel, "space-y-5 p-5")}
          >
            <Skeleton className="h-6 w-1/2" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        )}
        {selected && detail.isError && (
          <div className={cn(styles.panel, "space-y-2 p-5")}>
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
          <p
            role="status"
            className={cn(styles.panel, "text-muted-foreground p-5 text-sm")}
          >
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
