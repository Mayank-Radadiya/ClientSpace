import type { ReactElement, ReactNode } from "react";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import type { AttentionData } from "../server/attention";
import { RetryButton } from "./RetryButton";

const linkClass =
  "text-foreground rounded-sm font-medium underline decoration-[color:var(--portal-accent,var(--primary))] underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

function AttentionGroup({
  title,
  items,
  summary,
  footer,
}: {
  title: string;
  items: ReactElement[] | null;
  summary?: ReactNode;
  footer?: ReactNode;
}) {
  if (items?.length === 0) return null;

  return (
    <div className="min-w-0 space-y-2 px-4 py-4 sm:px-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="text-sm font-semibold">{title}</h3>
        {items && summary}
      </div>
      {items ? (
        <ul className="divide-border/60 divide-y">{items}</ul>
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p role="status" className="text-muted-foreground text-sm">
            Couldn’t load {title.toLowerCase()}
          </p>
          <RetryButton />
        </div>
      )}
      {items && footer}
    </div>
  );
}

function AttentionRow({
  title,
  href,
  detail,
  aside,
}: {
  title: string;
  href?: string;
  detail?: string;
  aside?: ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 text-sm">
      <div className="min-w-0 space-y-0.5 wrap-break-word">
        {href ? (
          <Link href={href} className={linkClass}>
            {title}
          </Link>
        ) : (
          <p className="font-medium">{title}</p>
        )}
        {detail && <p className="text-muted-foreground text-sm">{detail}</p>}
      </div>
      {aside}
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
              className={linkClass}
            >
              {data.workspaceHref ? "Open workspace" : "Sign in"}
            </Link>
          </div>
        ) : data ? (
          isEmpty ? (
            <div className="flex items-start gap-3 p-4 sm:p-5">
              <CheckCircle2
                aria-hidden="true"
                className="text-success size-5 shrink-0"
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
                items={
                  data.files?.items.map((file) => (
                    <AttentionRow
                      key={file.id}
                      title={file.name}
                      detail={file.projectName}
                      href={`/portal/projects/${file.projectId}/files`}
                    />
                  )) ?? null
                }
                footer={
                  data.files?.hasMore && (
                    <Link
                      href="/portal/documents"
                      className={`${linkClass} text-sm`}
                    >
                      Browse documents
                    </Link>
                  )
                }
              />
              <AttentionGroup
                title="Unsigned contracts"
                items={
                  data.contracts?.items.map((contract) => (
                    <AttentionRow
                      key={contract.id}
                      title={contract.title}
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
                      detail={
                        invoice.status === "overdue"
                          ? "Overdue"
                          : "Awaiting payment"
                      }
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
                    <Link
                      href="/portal/invoices"
                      className={`${linkClass} text-sm`}
                    >
                      View invoices
                    </Link>
                  )
                }
              />
              <AttentionGroup
                title="Unread messages"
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
                    <Link
                      href="/portal/messages"
                      className={`${linkClass} text-sm`}
                    >
                      View all conversations
                    </Link>
                  )
                }
              />
              <AttentionGroup
                title="Required onboarding steps"
                items={
                  data.checklist?.items.map((task) => (
                    <AttentionRow
                      key={task.id}
                      title={task.title}
                      detail={task.projectName}
                      href="/portal/onboarding"
                    />
                  )) ?? null
                }
                footer={
                  data.checklist?.hasMore && (
                    <Link
                      href="/portal/onboarding"
                      className={`${linkClass} text-sm`}
                    >
                      Open checklist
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
