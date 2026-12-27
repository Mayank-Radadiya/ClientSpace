"use client";

import {
  Activity,
  CheckCircle2,
  FileText,
  FolderOpen,
  ReceiptText,
  Users,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { QueryError } from "@/components/global/QueryError";
import { trpc } from "@/trpc/client";

function eventLabel(eventType: string, metadata: Record<string, unknown>) {
  const project = metadata.projectName ? ` “${metadata.projectName}”` : "";
  const invoice =
    typeof metadata.invoiceNumber === "number"
      ? ` #${metadata.invoiceNumber}`
      : "";
  const fileName = metadata.assetName ?? metadata.fileName;
  const map: Record<string, string> = {
    project_created: `Created project${project}`,
    project_updated: `Updated project${project}`,
    project_status_changed: `Project status updated${project}`,
    invoice_created: `Created invoice${invoice}`,
    invoice_paid: `Marked invoice${invoice} as paid`,
    invoice_sent: `Sent invoice${invoice}`,
    task_created: metadata.taskName
      ? `Added task “${metadata.taskName}”`
      : "Added a task",
    task_completed: metadata.taskName
      ? `Completed task “${metadata.taskName}”`
      : "Completed a task",
    milestone_completed: metadata.title
      ? `Completed milestone “${metadata.title}”`
      : "Completed a milestone",
    comment_added: "Posted a comment",
    comment_created: "Posted a comment",
    asset_uploaded: fileName ? `Uploaded “${fileName}”` : "Uploaded a file",
    file_uploaded: fileName ? `Uploaded “${fileName}”` : "Uploaded a file",
    client_created: metadata.clientName
      ? `Added client “${metadata.clientName}”`
      : "Added a client",
  };
  const key = eventType.replaceAll(".", "_");
  const fallback = key.replaceAll("_", " ");
  return map[key] ?? fallback.charAt(0).toUpperCase() + fallback.slice(1);
}

function eventIcon(eventType: string) {
  if (eventType.includes("invoice")) return ReceiptText;
  if (eventType.includes("project")) return FolderOpen;
  if (eventType.includes("task") || eventType.includes("milestone"))
    return CheckCircle2;
  if (eventType.includes("file") || eventType.includes("asset"))
    return FileText;
  if (eventType.includes("client")) return Users;
  return Activity;
}

const activityDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "UTC",
});

export function DashboardActivity() {
  const activity = trpc.activity.getActivityLogs.useQuery(
    { limit: 8 },
    { staleTime: 30_000 },
  );
  const events = activity.data?.logs ?? [];

  return (
    <Card className="min-w-0">
      <h2 className="px-4 pt-4 text-base font-semibold">Recent activity</h2>
      {activity.isLoading ? (
        <Skeleton className="m-4 h-24" />
      ) : activity.isError || !activity.data ? (
        <QueryError
          className="p-4"
          message="Unable to load recent activity."
          onRetry={() => void activity.refetch()}
          isRetrying={activity.isFetching}
        />
      ) : events.length === 0 ? (
        <p className="text-muted-foreground px-4 pt-2 pb-4 text-sm">
          No recent activity.
        </p>
      ) : (
        <ul className="divide-y px-4 pt-2 pb-1">
          {events.map(({ id, eventType, metadata, createdAt }) => {
            const Icon = eventIcon(eventType);
            const date = new Date(createdAt);
            return (
              <li key={id} className="flex items-start gap-2.5 py-2.5">
                <span className="bg-muted text-muted-foreground grid size-7 shrink-0 place-items-center rounded-md">
                  <Icon aria-hidden="true" className="size-3.5" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm wrap-anywhere">
                    {eventLabel(eventType, metadata ?? {})}
                  </p>
                  <time
                    dateTime={date.toISOString()}
                    className="text-muted-foreground text-xs tabular-nums"
                  >
                    {activityDate.format(date)} UTC
                  </time>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
