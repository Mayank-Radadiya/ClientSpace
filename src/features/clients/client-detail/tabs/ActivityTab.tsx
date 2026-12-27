"use client";

type Activity = {
  id: string;
  eventType: string;
  metadata: Record<string, unknown>;
  createdAt: Date;
};

type ActivityTabProps = {
  clientId: string;
  query: { data?: Activity[] | null; isLoading?: boolean };
};

function formatActivityLabel(
  eventType: string,
  metadata: Record<string, unknown>,
): string {
  if (eventType === "project_created")
    return `Project created: ${metadata.projectName ?? ""}`;
  if (eventType === "invoice_created")
    return `Invoice #${metadata.invoiceNumber ?? ""} created`;
  if (eventType === "invoice_paid") return `Invoice paid`;
  if (eventType === "comment_added") return `Comment added`;
  if (eventType === "file_uploaded")
    return `File uploaded: ${metadata.fileName ?? ""}`;
  return eventType.replace(/_/g, " ");
}

function formatRelativeDate(date: Date): string {
  const ms = Date.now() - date.getTime();
  const day = 24 * 60 * 60 * 1000;
  if (ms < day) return "Today";
  if (ms < day * 2) return "Yesterday";
  return `${Math.floor(ms / day)}d ago`;
}

export function ActivityTab({ query }: ActivityTabProps) {
  const activity = query.data ?? [];

  if (query.isLoading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="bg-muted h-12 animate-pulse rounded-(--radius-panel)"
          />
        ))}
      </div>
    );
  }

  if (activity.length === 0) {
    return (
      <div className="border-border bg-card flex flex-col items-center justify-center rounded-(--radius-panel) border py-16 shadow-(--shadow-panel)">
        <p className="text-muted-foreground text-sm font-medium">
          No activity yet
        </p>
        <p className="text-muted-foreground mt-1 text-xs">
          Activity will appear here as you work with this client
        </p>
      </div>
    );
  }

  return (
    <div className="border-border bg-card rounded-(--radius-panel) border p-5 shadow-(--shadow-panel)">
      <div className="relative space-y-0">
        {activity.map((a, i) => (
          <div key={a.id} className="relative flex gap-4 pb-5 last:pb-0">
            {i < activity.length - 1 && (
              <div className="bg-border absolute top-5 left-2 h-full w-px" />
            )}
            <div className="bg-background border-accent-blue relative z-10 mt-1 h-4 w-4 shrink-0 rounded-full border-2" />
            <div className="flex min-w-0 flex-1 items-start justify-between gap-4">
              <p className="text-foreground text-sm">
                {formatActivityLabel(a.eventType, a.metadata)}
              </p>
              <span className="text-muted-foreground shrink-0 text-xs whitespace-nowrap tabular-nums">
                {formatRelativeDate(
                  a.createdAt instanceof Date
                    ? a.createdAt
                    : new Date(a.createdAt),
                )}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
