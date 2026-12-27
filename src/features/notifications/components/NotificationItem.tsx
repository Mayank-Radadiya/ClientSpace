"use client";

import { useSyncExternalStore } from "react";
import { formatDistanceToNow } from "date-fns";
import {
  Bell,
  CheckCircle2,
  DollarSign,
  FileCheck,
  FileText,
  MessageSquare,
  Users,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

const icons: Partial<Record<string, LucideIcon>> = {
  "comment.added": MessageSquare,
  "message.received": MessageSquare,
  "annotation.resolved": CheckCircle2,
  "asset.approved": FileCheck,
  "asset.changes_requested": XCircle,
  "asset.uploaded": FileText,
  "invoice.paid": DollarSign,
  "invoice.overdue": DollarSign,
  "invoice.sent": DollarSign,
  "contract.signed": FileCheck,
  "contract.sent": FileText,
  "milestone.completed": CheckCircle2,
  "milestone.overdue": XCircle,
  "project.health_critical": XCircle,
  "member.invited": Users,
  "client.portal_viewed": Users,
  comment_added: MessageSquare,
  file_approved: CheckCircle2,
  file_rejected: XCircle,
  changes_requested: XCircle,
  file_uploaded: FileText,
};

const absoluteTime = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

const subscribe = () => () => {};

type NotificationItemProps = {
  id: string;
  type: string;
  title: string;
  body?: string | null;
  isRead: boolean;
  createdAt: Date | string;
  onClick: (id: string) => void;
};

export function NotificationItem({
  id,
  type,
  title,
  body,
  isRead,
  createdAt,
  onClick,
}: NotificationItemProps) {
  // Use the same absolute time on the server and during hydration.
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const Icon = Object.hasOwn(icons, type) ? (icons[type] ?? Bell) : Bell;
  const date = new Date(createdAt);
  const absolute = `${absoluteTime.format(date)} UTC`;

  return (
    <button
      type="button"
      id={`notification-item-${id}`}
      onClick={() => onClick(id)}
      className={cn(
        "transition-control hover:bg-muted focus-visible:ring-ring flex min-h-16 w-full items-start gap-3 px-3 py-3 text-left focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset",
        !isRead && "bg-accent-blue-soft",
      )}
    >
      <span className="bg-muted text-muted-foreground grid size-8 shrink-0 place-items-center rounded-md border">
        <Icon className="size-4" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span
          className={cn(
            "block text-sm leading-snug wrap-anywhere",
            !isRead && "font-semibold",
          )}
        >
          {title}
        </span>
        {body && (
          <span className="text-muted-foreground mt-1 line-clamp-2 text-xs wrap-anywhere">
            {body}
          </span>
        )}
        <time
          dateTime={date.toISOString()}
          title={absolute}
          className="text-muted-foreground mt-1.5 block text-xs tabular-nums"
        >
          {hydrated ? formatDistanceToNow(date, { addSuffix: true }) : absolute}
        </time>
      </span>
      {!isRead && (
        <span className="bg-accent-blue mt-1.5 size-2 shrink-0 rounded-full">
          <span className="sr-only">Unread</span>
        </span>
      )}
    </button>
  );
}
