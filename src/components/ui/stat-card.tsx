"use client";

import { Card } from "./card";
import { Badge } from "./badge";
import { type LucideIcon, TrendingUp, TrendingDown, Minus } from "lucide-react";
import { cn } from "@/lib/utils";
import { Skeleton } from "./skeleton";

// ─── Types ────────────────────────────────────────────────────────────────────

export type TrendDirection = "up" | "down" | "neutral";

interface StatCardProps {
  title: string;
  value: string | number;
  description?: string;
  change?: string;
  trend?: TrendDirection;
  icon?: LucideIcon;
  iconColor?: string;
  loading?: boolean;
  className?: string;
  index?: number;
}

export function StatCard({
  title,
  value,
  description,
  change,
  trend = "neutral",
  icon: Icon,
  loading,
  className,
}: StatCardProps) {
  if (loading) return <StatCardSkeleton className={className} />;
  const Trend = { up: TrendingUp, down: TrendingDown, neutral: Minus }[trend];
  return (
    <Card className={cn("min-w-0 gap-3 p-4 sm:p-5", className)}>
      <div className="flex items-center justify-between gap-3">
        <p className="text-muted-foreground text-sm font-medium wrap-anywhere">
          {title}
        </p>
        {Icon && (
          <Icon
            aria-hidden
            className="bg-muted text-muted-foreground size-7 shrink-0 rounded-md border p-1.5"
          />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 tabular-nums">
        <h3 className="text-2xl font-semibold tracking-tight wrap-anywhere">
          {value}
        </h3>
        {change && (
          <Badge
            dot={false}
            variant={
              trend === "up"
                ? "success"
                : trend === "down"
                  ? "error"
                  : "secondary"
            }
          >
            <Trend aria-hidden />
            {change}
          </Badge>
        )}
      </div>
      {description && (
        <p className="text-muted-foreground text-xs leading-5 wrap-anywhere">
          {description}
        </p>
      )}
    </Card>
  );
}

export function StatCardSkeleton({ className }: { className?: string }) {
  return (
    <Card
      className={cn("min-w-0 gap-3 p-4 sm:p-5", className)}
      aria-busy="true"
    >
      <Skeleton className="h-5 w-20" />
      <Skeleton className="h-8 w-28" />
      <Skeleton className="h-4 w-2/3" />
    </Card>
  );
}
