"use client";

import { useState } from "react";
import { AlertTriangle, Sparkles, X } from "lucide-react";
import { cn } from "@/lib/utils";

interface PlanLimitBannerProps {
  current: number;
  limit: number;
  feature: string;
  className?: string;
}

export function PlanLimitBanner({
  current,
  limit,
  feature,
  className,
}: PlanLimitBannerProps) {
  const [dismissed, setDismissed] = useState(false);
  const percentage = (current / limit) * 100;

  if (dismissed || percentage < 80) return null;

  const isAtLimit = current >= limit;

  return (
    <div
      className={cn(
        "flex items-center gap-3 rounded-xl border px-4 py-3 text-sm",
        isAtLimit
          ? "border-danger/25 bg-danger-soft text-danger"
          : "border-warning/25 bg-warning-soft text-warning",
        className,
      )}
    >
      <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
      <span className="flex-1 font-medium tabular-nums">
        {isAtLimit
          ? `${feature} limit reached. Upgrade to add more.`
          : `${current} of ${limit} ${feature} used. Upgrade soon.`}
      </span>
      <a
        href="/settings/billing"
        className="focus-visible:ring-ring/70 focus-visible:ring-offset-background flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold hover:underline focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
      >
        <Sparkles className="size-3" aria-hidden="true" />
        Upgrade
      </a>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Dismiss"
        className="text-muted-foreground hover:text-foreground hover:bg-muted/60 focus-visible:ring-ring/70 focus-visible:ring-offset-background transition-control cursor-pointer rounded-md p-1 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
      >
        <X className="size-4" />
      </button>
    </div>
  );
}
