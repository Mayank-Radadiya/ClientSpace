"use client";

import { motion } from "motion/react";
import { Lock, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

interface PremiumGateOverlayProps {
  feature: string;
  limit?: number;
  current?: number;
  className?: string;
}

export function PremiumGateOverlay({
  feature,
  limit,
  current,
  className,
}: PremiumGateOverlayProps) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.18, ease: [0.25, 1, 0.5, 1] }}
      className={cn(
        "bg-card border-border relative flex flex-col items-center justify-center rounded-xl border p-8 text-center shadow-(--shadow-panel)",
        className,
      )}
    >
      <div className="relative z-10 space-y-5">
        <div className="bg-accent-blue-soft text-accent-blue border-accent-blue/20 mx-auto flex size-12 items-center justify-center rounded-xl border">
          <Lock className="size-5" aria-hidden="true" />
        </div>

        <div className="space-y-1.5">
          <h3 className="text-foreground text-base font-semibold tabular-nums">
            {current !== undefined && limit !== undefined
              ? `${feature} limit reached (${current}/${limit})`
              : `Unlock ${feature}`}
          </h3>
          <p className="text-muted-foreground max-w-xs text-sm">
            Upgrade to Pro to unlock unlimited {feature.toLowerCase()} and
            advanced features.
          </p>
        </div>

        <a
          href="/settings/billing"
          className={cn(
            "bg-primary text-primary-foreground hover:bg-primary-hover transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-medium shadow-(--shadow-primary) focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none motion-safe:active:scale-[0.98]",
          )}
        >
          <Sparkles className="size-4" aria-hidden="true" />
          Upgrade to Pro
        </a>
      </div>
    </motion.div>
  );
}
