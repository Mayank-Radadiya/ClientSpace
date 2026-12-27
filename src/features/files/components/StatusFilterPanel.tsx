"use client";

import { Folder, CheckCircle, Clock, AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import type { StatusFilter } from "../hooks/useFilesFilters";

type StatusFilterPanelProps = {
  selectedStatus: StatusFilter;
  onStatusChange: (status: StatusFilter) => void;
  statusCounts?: Record<StatusFilter, number>;
};

const statusFilters: {
  value: StatusFilter;
  label: string;
  icon: typeof Folder;
}[] = [
  { value: "all", label: "All statuses", icon: Folder },
  { value: "pending_review", label: "Pending review", icon: Clock },
  { value: "approved", label: "Approved", icon: CheckCircle },
  { value: "changes_requested", label: "Changes requested", icon: AlertCircle },
];

export function StatusFilterPanel({
  selectedStatus,
  onStatusChange,
  statusCounts,
}: StatusFilterPanelProps) {
  return (
    <div className="min-w-0">
      <h3 className="text-muted-foreground mb-1 px-1 text-xs font-medium">
        Approval status
      </h3>
      <div className="flex flex-wrap gap-1 p-0.5 lg:flex-col">
        {statusFilters.map((filter) => {
          const Icon = filter.icon;
          const count = statusCounts?.[filter.value];
          const isSelected = selectedStatus === filter.value;

          return (
            <button
              key={filter.value}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onStatusChange(filter.value)}
              className={cn(
                "group focus-visible:ring-ring/70 focus-visible:ring-offset-background flex min-h-8 shrink-0 cursor-pointer items-center justify-between gap-2 rounded-md border-l-2 border-transparent px-2 text-sm whitespace-nowrap duration-(--duration-fast) ease-(--ease-out-quart) focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none motion-safe:transition-[background-color,border-color] pointer-coarse:min-h-11",
                isSelected
                  ? "border-(--accent-blue) bg-(--accent-blue-soft) font-medium text-(--link)"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <div className="flex items-center gap-3">
                <Icon
                  className={cn(
                    "h-4 w-4",
                    isSelected
                      ? "text-primary"
                      : "text-muted-foreground group-hover:text-foreground",
                  )}
                />
                <span>{filter.label}</span>
              </div>
              {count !== undefined && (
                <span
                  className={cn(
                    "text-xs tabular-nums",
                    isSelected ? "text-(--link)" : "text-muted-foreground",
                  )}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
