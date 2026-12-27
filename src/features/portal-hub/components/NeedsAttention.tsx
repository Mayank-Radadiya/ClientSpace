import type { ReactElement, ReactNode } from "react";
import Link from "next/link";
import { CheckCircle2, ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import type { AttentionData } from "../server/attention";
import { RetryButton } from "./RetryButton";

const linkClass =
  "hover:bg-muted inline-flex min-h-8 items-center gap-1.5 rounded-md px-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring pointer-coarse:min-h-11";

function AttentionGroup({
  title,
  items,
  hasMore,
  summary,
  footer,
}: {
  title: string;
  items: ReactElement[] | null;
  hasMore?: boolean;
  summary?: ReactNode;
  footer?: ReactNode;
}) {
  if (items?.length === 0) return null;

  return (
    <div className="min-w-0 px-3 py-3 sm:px-4">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1 pb-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          {title}
          {items && (
            <span className="text-muted-foreground bg-muted rounded-md px-1.5 py-0.5 text-xs font-medium tabular-nums">
              {items.length}
              {hasMore ? " shown" : ""}
            </span>
          )}
        </h3>
        {items && summary}
      </div>
      {items ? (
        <ul className="divide-y border-y">{items}</ul>
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p role="status" className="text-muted-foreground text-sm">
            Couldn’t load {title.toLowerCase()}
          </p>
          <RetryButton />
        </div>
      )}
      {items && footer && <div className="mt-2">{footer}</div>}
    </div>
  );
}

function AttentionRow({
  title,
  href,
  detail,
  status,
  aside,
  monospaced,
}: {
  title: string;
  href?: string;
  detail?: string;
  status: "Overdue" | "Pending" | "Unsigned" | "Unread" | "Required";
  aside?: ReactNode;
  monospaced?: boolean;
}) {
  const variant =
    status === "Overdue"
      ? "error"
      : status === "Unread"
        ? "secondary"
        : "warning";
  const titleClass = monospaced
    ? "font-mono font-medium tabular-nums"
    : "font-medium";
  const summary = (
    <div className="min-w-0 text-left wrap-anywhere">
      <p className={titleClass}>{title}</p>
      {detail && <p className="text-muted-foreground text-xs">{detail}</p>}
    </div>
  );
  const content = (
    <>
      {summary}
      <span className="flex items-center justify-end gap-2">
        {aside}
        <Badge dot variant={variant} className="whitespace-nowrap">
          {status}
        </Badge>
        {href && (
          <ChevronRight
            aria-hidden="true"
            className="text-muted-foreground size-4 shrink-0"
          />
        )}
      </span>
    </>
  );
  const rowClass =
    "grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-1.5 py-2 text-sm";

  return (
    <li>
      {href ? (
        <Link
          href={href}
          className={`${rowClass} hover:bg-muted/40 focus-visible:outline-ring focus-visible:outline-2 focus-visible:-outline-offset-2`}
        >
          {content}
        </Link>
      ) : (
        <div className={rowClass}>{content}</div>
      )}
    </li>
  );
}

function money(cents: number, currency: string) {
  return new Intl.NumberFormat("en", {
    style: "currency",
    currency,
    currencyDisplay: "code",
  }).format(cents / 100);
}

type AttentionResult = AttentionData | { workspaceHref: string | null } | null;

export function NeedsAttention({ data }: { data: AttentionResult }) {
  const needsWorkspace = data && "workspaceHref" in data;
  const isEmpty =
    data &&
    !needsWorkspace &&
    Object.values(data).every((group) => group?.items.length === 0);

  return (
    <section
      aria-labelledby="needs-attention-title"
      className="min-w-0 space-y-3"
    >
      <h2 id="needs-attention-title" className="text-lg font-semibold">
        Needs attention
      </h2>
      <div className="bg-card divide-border divide-y rounded-xl border">
        {needsWorkspace ? (
          <div className="flex flex-wrap items-center gap-3 p-4 text-sm sm:p-5">
            <p role="alert">
              Open your workspace to see what needs your attention.
            </p>
            <Link
              href={data.workspaceHref ?? "/login?next=%2Fportal"}
              className={`${linkClass} border`}
            >
              {data.workspaceHref ? "Open workspace" : "Sign in"}
            </Link>
          </div>
        ) : data ? (
          isEmpty ? (
            <div className="flex items-start gap-3 p-4 sm:p-5">
              <CheckCircle2
                aria-hidden="true"
                className="text-muted-foreground size-5 shrink-0"
              />
              <div className="space-y-1">
                <p className="text-sm font-medium">All caught up</p>
                <p className="text-muted-foreground text-sm">
                  New requests will appear here.
                </p>
              </div>
            </div>
          ) : (
            <>
              <AttentionGroup
                title="File approvals"
                hasMore={data.files?.hasMore}
                items={
                  data.files?.items.map((file) => (
                    <AttentionRow
                      key={file.id}
                      title={file.name}
                      status="Pending"
                      detail={file.projectName}
                      href={`/portal/projects/${file.projectId}/files`}
                    />
                  )) ?? null
                }
                footer={
                  data.files?.hasMore && (
                    <Link href="/portal/documents" className={linkClass}>
                      Browse documents
                      <ChevronRight
                        aria-hidden="true"
                        className="text-muted-foreground size-4"
                      />
                    </Link>
                  )
                }
              />
              <AttentionGroup
                title="Unsigned contracts"
                hasMore={data.contracts?.hasMore}
                items={
                  data.contracts?.items.map((contract) => (
                    <AttentionRow
                      key={contract.id}
                      title={contract.title}
                      status="Unsigned"
                      detail={
                        contract.hasActiveSigningLink
                          ? "Use the signing link your team shared."
                          : "Ask your team for a signing link."
                      }
                    />
                  )) ?? null
                }
                footer={
                  data.contracts?.hasMore && (
                    <p className="text-muted-foreground text-sm">
                      Check your email for other contracts awaiting signature.
                    </p>
                  )
                }
              />
              <AttentionGroup
                title="Unpaid invoices"
                hasMore={data.invoices?.hasMore}
                summary={
                  data.invoices && (
                    <ul
                      aria-label="Outstanding totals by currency"
                      className="flex flex-wrap gap-x-3 text-sm font-medium tabular-nums"
                    >
                      {data.invoices.totals.map(({ currency, cents }) => (
                        <li key={currency}>{money(cents, currency)}</li>
                      ))}
                    </ul>
                  )
                }
                items={
                  data.invoices?.items.map((invoice) => (
                    <AttentionRow
                      key={invoice.id}
                      title={`INV-${invoice.number}`}
                      href={`/portal/invoices/${invoice.id}`}
                      status={
                        invoice.status === "overdue" ? "Overdue" : "Pending"
                      }
                      monospaced
                      aside={
                        <span className="tabular-nums">
                          {money(invoice.amountCents, invoice.currency)}
                        </span>
                      }
                    />
                  )) ?? null
                }
                footer={
                  data.invoices?.hasMore && (
                    <Link href="/portal/invoices" className={linkClass}>
                      View invoices
                      <ChevronRight
                        aria-hidden="true"
                        className="text-muted-foreground size-4"
                      />
                    </Link>
                  )
                }
              />
              <AttentionGroup
                title="Unread messages"
                hasMore={data.messages?.hasMore}
                summary={
                  data.messages && (
                    <p className="text-muted-foreground text-sm tabular-nums">
                      {data.messages.unreadCount} unread
                    </p>
                  )
                }
                items={
                  data.messages?.items.map((thread) => (
                    <AttentionRow
                      key={thread.id}
                      title={thread.subject}
                      status="Unread"
                      href={`/portal/messages?thread=${thread.id}`}
                      aside={
                        <span className="text-muted-foreground tabular-nums">
                          {thread.unreadCount} unread
                        </span>
                      }
                    />
                  )) ?? null
                }
                footer={
                  data.messages?.hasMore && (
                    <Link href="/portal/messages" className={linkClass}>
                      View all conversations
                      <ChevronRight
                        aria-hidden="true"
                        className="text-muted-foreground size-4"
                      />
                    </Link>
                  )
                }
              />
              <AttentionGroup
                title="Required onboarding steps"
                hasMore={data.checklist?.hasMore}
                items={
                  data.checklist?.items.map((task) => (
                    <AttentionRow
                      key={task.id}
                      title={task.title}
                      status="Required"
                      detail={task.projectName}
                      href="/portal/onboarding"
                    />
                  )) ?? null
                }
                footer={
                  data.checklist?.hasMore && (
                    <Link href="/portal/onboarding" className={linkClass}>
                      Open checklist
                      <ChevronRight
                        aria-hidden="true"
                        className="text-muted-foreground size-4"
                      />
                    </Link>
                  )
                }
              />
            </>
          )
        ) : (
          <div className="flex flex-wrap items-center gap-3 p-4 sm:p-5">
            <p role="status" className="text-muted-foreground text-sm">
              Couldn’t load the items that need your attention.
            </p>
            <RetryButton />
          </div>
        )}
      </div>
    </section>
  );
}

export async function PortalAttention({
  data,
}: {
  data: Promise<AttentionResult>;
}) {
  return <NeedsAttention data={await data} />;
}

export function NeedsAttentionSkeleton() {
  return (
    <div role="status" className="space-y-3">
      <span className="sr-only">Loading items that need your attention</span>
      <Skeleton className="h-6 w-36 motion-reduce:animate-none" />
      <div className="bg-card space-y-4 rounded-xl border p-4 sm:p-5">
        <Skeleton className="h-4 w-28 motion-reduce:animate-none" />
        <Skeleton className="h-8 w-1/2 motion-reduce:animate-none" />
        <Skeleton className="h-4 w-32 motion-reduce:animate-none" />
        <Skeleton className="h-8 w-2/3 motion-reduce:animate-none" />
      </div>
    </div>
  );
}
