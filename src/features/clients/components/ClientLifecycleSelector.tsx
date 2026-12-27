"use client";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { trpc } from "@/trpc/client";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  Sparkles,
  CheckCircle2,
  PauseCircle,
  XCircle,
  Archive,
  ChevronDown,
  type LucideIcon,
} from "lucide-react";
import type { ClientLifecycleStatus } from "../server/router";

// ─── Config ───────────────────────────────────────────────────────────────────

interface LifecycleOption {
  value: ClientLifecycleStatus;
  label: string;
  description: string;
  colorClass: string;
  surface: string;
  Icon: LucideIcon;
}

const LIFECYCLE_OPTIONS: LifecycleOption[] = [
  {
    value: "prospect",
    label: "Prospect",
    description: "Potential client — not yet active",
    colorClass: "text-muted-foreground",
    surface: "bg-muted",
    Icon: Sparkles,
  },
  {
    value: "active",
    label: "Active",
    description: "Currently engaged on work",
    colorClass: "text-success",
    surface: "bg-success-soft",
    Icon: CheckCircle2,
  },
  {
    value: "on_hold",
    label: "On hold",
    description: "Paused — check back in",
    colorClass: "text-(--info)",
    surface: "bg-muted",
    Icon: PauseCircle,
  },
  {
    value: "churned",
    label: "Churned",
    description: "Relationship ended",
    colorClass: "text-danger",
    surface: "bg-danger-soft",
    Icon: XCircle,
  },
  {
    value: "archived",
    label: "Archived",
    description: "Fully closed — read-only",
    colorClass: "text-muted-foreground",
    surface: "bg-muted",
    Icon: Archive,
  },
];

// ─── Props ────────────────────────────────────────────────────────────────────

interface ClientLifecycleSelectorProps {
  clientId: string;
  currentStatus: ClientLifecycleStatus;
  role: "owner" | "admin" | "member" | "client";
  onSuccess?: () => void;
}

// ─── Component ────────────────────────────────────────────────────────────────

export function ClientLifecycleSelector({
  clientId,
  currentStatus,
  role,
  onSuccess,
}: ClientLifecycleSelectorProps) {
  const utils = trpc.useUtils();

  const updateLifecycle = trpc.clients.updateLifecycle.useMutation({
    onSuccess: (data) => {
      const label = data.lifecycleStatus?.replace("_", " ") ?? "updated";
      toast.success(`Status updated to ${label}`);
      utils.clients.getClientById.invalidate({ clientId });
      utils.clients.getBootstrap.invalidate();
      onSuccess?.();
    },
    onError: (err) => toast.error(err.message),
  });

  const current: LifecycleOption =
    LIFECYCLE_OPTIONS.find((o) => o.value === currentStatus) ??
    LIFECYCLE_OPTIONS[1]!;
  const canChange = role === "owner" || role === "admin";

  const badgeClass = cn(
    "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap",
    current.colorClass,
    current.surface,
  );
  const label = (
    <>
      <span
        aria-hidden="true"
        className="size-1.5 shrink-0 rounded-full bg-current"
      />
      {current.label}
    </>
  );

  if (!canChange) return <span className={badgeClass}>{label}</span>;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Client status: ${current.label}`}
        disabled={updateLifecycle.isPending}
        className={cn(
          badgeClass,
          "transition-control border border-current/50 hover:border-current pointer-coarse:min-h-11",
        )}
      >
        {label}
        <ChevronDown className="size-3" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuRadioGroup
          value={currentStatus}
          onValueChange={(value) => {
            const option = LIFECYCLE_OPTIONS.find(
              (item) => item.value === value,
            );
            if (option && option.value !== currentStatus) {
              updateLifecycle.mutate({
                clientId,
                lifecycleStatus: option.value,
              });
            }
          }}
        >
          {LIFECYCLE_OPTIONS.map(
            ({ value, label, description, colorClass, Icon }) => (
              <DropdownMenuRadioItem
                key={value}
                value={value}
                className="items-start gap-2 py-2"
              >
                <Icon
                  className={cn("mt-0.5 size-4 shrink-0", colorClass)}
                  aria-hidden="true"
                />
                <span className="flex flex-col gap-0.5">
                  <span className={cn("text-sm font-medium", colorClass)}>
                    {label}
                  </span>
                  <span className="text-muted-foreground text-xs">
                    {description}
                  </span>
                </span>
              </DropdownMenuRadioItem>
            ),
          )}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
