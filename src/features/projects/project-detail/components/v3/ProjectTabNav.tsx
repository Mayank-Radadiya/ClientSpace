"use client";

import { Flag, FolderOpen, ReceiptText, Activity } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ActiveSection } from "../../types";

const tabs = [
  { id: "milestones", label: "Milestones", icon: Flag },
  { id: "files", label: "Files & assets", icon: FolderOpen },
  { id: "invoices", label: "Invoices", icon: ReceiptText },
  { id: "activity", label: "Activity", icon: Activity },
] as const;

interface ProjectTabNavProps {
  activeTab: ActiveSection;
  onTabChange: (tab: ActiveSection) => void;
  counts: Record<ActiveSection, number>;
  unreadTabs?: Set<string>;
  hideInvoices?: boolean;
}

export function ProjectTabNav({
  activeTab,
  onTabChange,
  counts,
  unreadTabs,
  hideInvoices = false,
}: ProjectTabNavProps) {
  return (
    <nav aria-label="Project sections" className="px-4 sm:px-6">
      <div className="flex flex-wrap gap-1 border-b">
        {tabs
          .filter((tab) => !hideInvoices || tab.id !== "invoices")
          .map(({ id, label, icon: Icon }) => {
            const active = id === activeTab;
            const count = counts[id];
            return (
              <button
                key={id}
                type="button"
                aria-current={active ? "true" : undefined}
                onClick={() => onTabChange(id)}
                className={cn(
                  "focus-visible:ring-ring/70 focus-visible:ring-offset-background relative flex min-h-10 cursor-pointer items-center gap-1.5 rounded-t-md px-2 text-sm font-medium duration-(--duration-fast) focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none motion-safe:transition-colors sm:px-3 pointer-coarse:min-h-11",
                  active
                    ? "bg-(--accent-blue-soft) text-(--link)"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Icon aria-hidden className="size-4 shrink-0" />
                {label}
                {count > 0 && (
                  <span className="text-muted-foreground text-xs tabular-nums">
                    {count}
                  </span>
                )}
                {unreadTabs?.has(id) && !active && (
                  <>
                    <span
                      aria-hidden
                      className="size-1.5 rounded-full bg-(--accent-blue)"
                    />
                    <span className="sr-only">Unread</span>
                  </>
                )}
                <span
                  aria-hidden
                  className={cn(
                    "absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-(--accent-blue) duration-(--duration-base) ease-(--ease-out-quart) motion-safe:transition-[transform,opacity]",
                    active ? "scale-x-100 opacity-100" : "scale-x-50 opacity-0",
                  )}
                />
              </button>
            );
          })}
      </div>
    </nav>
  );
}
