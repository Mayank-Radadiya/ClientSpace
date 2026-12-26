import type { ReactNode } from "react";
import {
  Download,
  File,
  FolderKanban,
  Link2Off,
  LockKeyhole,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type { readShare } from "../server/public-share";
import { SharePasswordForm } from "./SharePasswordForm";

type ShareResult = Awaited<ReturnType<typeof readShare>>;
type ViewState = ShareResult | { state: "limited" };

const reviewStatus = {
  not_started: "Not started",
  in_progress: "In progress",
  on_hold: "On hold",
  completed: "Completed",
  review: "In review",
  archived: "Archived",
  pending_review: "Pending review",
  approved: "Approved",
  changes_requested: "Changes requested",
};

function formatDate(value: Date | string) {
  const date = new Date(value);
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(date);
}

export function PublicShareFrame({ children }: { children: ReactNode }) {
  return (
    <main className="bg-muted/40 min-h-svh px-4 py-10 sm:px-8 sm:py-24">
      <div className="mx-auto max-w-lg">
        <p className="text-foreground mb-4 px-1 text-sm font-semibold">
          ClientSpace
        </p>
        <section className="border-border bg-card text-card-foreground space-y-6 rounded-xl border p-5 sm:p-8">
          {children}
        </section>
      </div>
    </main>
  );
}

export function PublicShareNotice({
  heading,
  description,
}: {
  heading: string;
  description: string;
}) {
  return (
    <PublicShareFrame>
      <div className="space-y-4">
        <span className="bg-muted text-muted-foreground inline-flex rounded-md p-2.5">
          <Link2Off className="size-5" aria-hidden="true" />
        </span>
        <div className="space-y-2">
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            {heading}
          </h1>
          <p className="text-muted-foreground text-sm leading-6">
            {description}
          </p>
        </div>
      </div>
    </PublicShareFrame>
  );
}

export function PublicShareView({
  token,
  result,
}: {
  token: string;
  result: ViewState;
}) {
  if (result.state === "unavailable") {
    return (
      <PublicShareNotice
        heading="Share link unavailable"
        description="Ask the person who shared this link to send you a new one."
      />
    );
  }

  if (result.state === "limited") {
    return (
      <PublicShareNotice
        heading="Too many requests"
        description="Wait a few minutes, then try opening the link again."
      />
    );
  }

  if (result.state === "locked") {
    return (
      <PublicShareFrame>
        <div className="space-y-4">
          <span className="bg-muted text-muted-foreground inline-flex rounded-md p-2.5">
            <LockKeyhole className="size-5" aria-hidden="true" />
          </span>
          <div className="space-y-2">
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
              Unlock this share
            </h1>
            <p className="text-muted-foreground text-sm leading-6">
              Enter the password from the person who shared the link.
            </p>
          </div>
        </div>
        <SharePasswordForm token={token} />
      </PublicShareFrame>
    );
  }

  const { target } = result;
  const isAsset = target.kind === "asset";
  const Icon = isAsset ? File : FolderKanban;
  const date = isAsset ? target.updatedAt : target.deadline;

  return (
    <PublicShareFrame>
      <div className="flex min-w-0 items-start gap-4">
        <span className="bg-muted text-muted-foreground shrink-0 rounded-md p-2.5">
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 space-y-1">
          <p className="text-muted-foreground text-sm">
            {isAsset ? "Shared asset" : "Shared project"}
          </p>
          <h1 className="text-xl font-semibold tracking-tight wrap-anywhere sm:text-2xl">
            {target.name}
          </h1>
        </div>
      </div>

      <dl className="border-border grid grid-cols-2 gap-4 border-t pt-5 text-sm">
        <div className="space-y-1">
          <dt className="text-muted-foreground">Status</dt>
          <dd className="font-medium">{reviewStatus[target.status]}</dd>
        </div>
        <div className="space-y-1">
          <dt className="text-muted-foreground">
            {isAsset ? "Last updated" : "Due date"}
          </dt>
          <dd className="font-medium tabular-nums">
            <time
              dateTime={typeof date === "string" ? date : date.toISOString()}
            >
              {formatDate(date)}
            </time>
          </dd>
        </div>
      </dl>

      {target.kind === "asset" &&
        (target.downloadReceipt ? (
          <Button
            asChild
            className="bg-foreground text-background hover:bg-foreground/85 w-full sm:w-auto"
          >
            <a
              href={`/api/share/${token}/download?receipt=${encodeURIComponent(target.downloadReceipt)}`}
              download
            >
              <Download aria-hidden="true" />
              Download file
            </a>
          </Button>
        ) : (
          <p className="text-muted-foreground text-sm">
            A file download is unavailable.
          </p>
        ))}
    </PublicShareFrame>
  );
}
