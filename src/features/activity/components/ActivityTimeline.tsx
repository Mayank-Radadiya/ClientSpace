"use client";

import { format, isToday, isYesterday, startOfDay } from "date-fns";
import {
  Activity,
  CircleCheck,
  FileText,
  FolderKanban,
  MessageSquare,
  Receipt,
  Upload,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { ActivityEventMetadata } from "@/db/schema";

type TimelineMetadata =
  | ActivityEventMetadata
  | { event: "invoice.created"; invoiceNumber: number };

type ActivityRow = {
  id: string;
  metadata: TimelineMetadata;
  createdAt: Date | string;
  actor?: {
    id: string;
    name: string;
    avatarUrl: string | null;
    email: string;
    role?: string | null;
  } | null;
  actorRole?: string | null;
  project?: { id: string; name: string } | null;
};

interface ActivityTimelineProps {
  items: ActivityRow[];
  showProject?: boolean;
  maxHeight?: string;
  workspaceFeed?: boolean;
  filtered?: boolean;
}

const eventIcons: Partial<Record<TimelineMetadata["event"], LucideIcon>> = {
  "project.created": FolderKanban,
  "project.status_changed": FolderKanban,
  "asset.uploaded": Upload,
  "asset.approved": CircleCheck,
  "asset.changes_requested": FileText,
  "invoice.created": Receipt,
  "invoice.sent": Receipt,
  "invoice.paid": Receipt,
  "comment.created": MessageSquare,
  "client.invited": UserPlus,
  "milestone.completed": CircleCheck,
  "contract.signed": FileText,
};

function toLabel(metadata: TimelineMetadata): string {
  switch (metadata.event) {
    case "project.created":
      return `created project "${metadata.projectName}"`;
    case "project.status_changed":
      return `changed project status from ${metadata.from} to ${metadata.to}`;
    case "asset.uploaded":
      return `uploaded "${metadata.assetName}" (v${metadata.versionNumber})`;
    case "asset.approved":
      return `approved "${metadata.assetName}"`;
    case "asset.changes_requested":
      return `requested changes on "${metadata.assetName}"`;
    case "invoice.created":
      return `created invoice #${metadata.invoiceNumber}`;
    case "invoice.sent":
      return `sent invoice #${metadata.invoiceNumber}`;
    case "invoice.paid":
      return `marked invoice #${metadata.invoiceNumber} as paid`;
    case "comment.created":
      return "added a comment";
    case "client.invited":
      return `invited ${metadata.email}`;
    case "milestone.completed":
      return `completed milestone "${metadata.title}"`;
    case "contract.signed":
      return `signed "${metadata.contractTitle}"`;
    default:
      return "performed an action";
  }
}

function dateHeaderLabel(day: Date): string {
  if (isToday(day)) return "Today";
  if (isYesterday(day)) return "Yesterday";
  return format(day, "MMMM d, yyyy");
}

function initials(nameOrEmail: string | undefined): string {
  if (!nameOrEmail) return "U";
  const chunks = nameOrEmail.trim().split(/\s+/).slice(0, 2);
  const chars = chunks.map((c) => c.charAt(0).toUpperCase()).join("");
  return chars || "U";
}

export function ActivityTimeline({
  items,
  showProject = false,
  maxHeight = "420px",
  workspaceFeed = false,
  filtered = false,
}: ActivityTimelineProps) {
  if (!items.length) {
    if (!workspaceFeed) {
      return (
        <div className="text-muted-foreground bg-card rounded-xl border p-6 text-sm">
          No activity yet - events will appear here as work progresses.
        </div>
      );
    }

    return (
      <div
        role="status"
        className="bg-card flex items-start gap-3 rounded-xl border p-4 shadow-(--shadow-panel) sm:p-5"
      >
        <span className="bg-muted text-muted-foreground grid size-9 shrink-0 place-items-center rounded-md border">
          <Activity className="size-4" aria-hidden />
        </span>
        <div>
          <p className="text-sm font-medium">
            {filtered ? "No matching recent events" : "No activity yet"}
          </p>
          <p className="text-muted-foreground mt-1 text-sm">
            {filtered
              ? "Choose another event type."
              : "Events will appear here as work progresses."}
          </p>
        </div>
      </div>
    );
  }

  const DayHeading = workspaceFeed ? "h2" : "h3";
  const sorted = [...items].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );

  const groups = new Map<string, { day: Date; rows: ActivityRow[] }>();
  for (const item of sorted) {
    const day = startOfDay(new Date(item.createdAt));
    const key = day.toISOString();
    if (!groups.has(key)) {
      groups.set(key, { day, rows: [] });
    }
    groups.get(key)!.rows.push(item);
  }

  return (
    <div
      className={cn(
        "bg-card rounded-xl border",
        workspaceFeed && "shadow-(--shadow-panel)",
      )}
    >
      <ScrollArea style={{ maxHeight }}>
        <div className={cn("space-y-6 p-4", workspaceFeed && "sm:p-5")}>
          {Array.from(groups.values()).map((group) => (
            <div key={group.day.toISOString()} className="space-y-3">
              <DayHeading
                className={cn(
                  "text-muted-foreground text-xs font-semibold",
                  workspaceFeed ? "tabular-nums" : "tracking-wide uppercase",
                )}
              >
                {dateHeaderLabel(group.day)}
              </DayHeading>

              <ul className={workspaceFeed ? undefined : "space-y-3"}>
                {group.rows.map((item) => {
                  const signer =
                    item.metadata.event === "contract.signed"
                      ? item.metadata.clientName
                      : null;
                  const actorName =
                    signer ??
                    item.actor?.name ??
                    item.actor?.email ??
                    "Someone";
                  const label = toLabel(item.metadata);
                  const isClientActor =
                    signer !== null ||
                    item.actor?.role === "client" ||
                    item.actorRole === "client";

                  const Icon = eventIcons[item.metadata.event] ?? Activity;
                  const date = new Date(item.createdAt);
                  return (
                    <li
                      key={item.id}
                      className={cn(
                        "flex items-start gap-3",
                        workspaceFeed &&
                          "relative py-3 before:absolute before:inset-y-0 before:start-4 before:border-s first:pt-0 last:pb-0 last:before:bottom-auto last:before:h-4",
                      )}
                    >
                      {workspaceFeed ? (
                        <span className="bg-muted text-muted-foreground relative grid size-8 shrink-0 place-items-center rounded-md border">
                          <Icon className="size-4" aria-hidden />
                        </span>
                      ) : (
                        <Avatar className="h-8 w-8">
                          {!signer && item.actor?.avatarUrl ? (
                            <AvatarImage
                              src={item.actor.avatarUrl}
                              alt={actorName}
                            />
                          ) : null}
                          <AvatarFallback>{initials(actorName)}</AvatarFallback>
                        </Avatar>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 wrap-anywhere">
                          <span className="text-sm font-medium">
                            {actorName}
                          </span>
                          {isClientActor ? (
                            <Badge
                              variant={workspaceFeed ? "default" : "outline"}
                              dot={workspaceFeed}
                              size="sm"
                            >
                              Client
                            </Badge>
                          ) : null}
                          <span className="text-muted-foreground text-sm">
                            {label}
                          </span>
                        </div>

                        <div className="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs wrap-anywhere">
                          <time
                            dateTime={date.toISOString()}
                            className="whitespace-nowrap tabular-nums"
                          >
                            {format(date, "h:mm a")}
                          </time>
                          {showProject && item.project?.name ? (
                            <>
                              <span aria-hidden>·</span>
                              <span>{item.project.name}</span>
                            </>
                          ) : null}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </ScrollArea>
    </div>
  );
}
