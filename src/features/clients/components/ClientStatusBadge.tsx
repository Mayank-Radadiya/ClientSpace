import { cn } from "@/lib/utils";
import type { ClientDisplayStatus } from "../client.types";
import { statusLabel } from "../utils/formatters";

const statusColors: Record<ClientDisplayStatus, string> = {
  active: "bg-success-soft text-success",
  pending: "bg-warning-soft text-warning",
  inactive: "bg-muted text-muted-foreground",
  archived: "bg-muted text-muted-foreground",
};

export function StatusBadge({
  status,
  pendingInvite,
}: {
  status: ClientDisplayStatus;
  pendingInvite: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        statusColors[status],
      )}
    >
      <span
        aria-hidden="true"
        className="size-1.5 shrink-0 rounded-full bg-current"
      />
      {status === "pending" && pendingInvite ? "Invited" : statusLabel(status)}
    </span>
  );
}
