"use client";

// src/app/(dashboard)/analytics/_components/AnalyticsPageClient.tsx
// Analytics dashboard — aggregated stats, revenue chart, and project health overview.

import { RevenueChart } from "@/features/analytics/components/RevenueChart";
import { StatsCards } from "@/features/analytics/components/StatsCards";
import type { ReactNode } from "react";

// FIX: Analytics page was empty — now renders real stats and revenue chart from existing tRPC procedures

export function AnalyticsPageClient({ pulseLink }: { pulseLink?: ReactNode }) {
  return (
    <div className="mx-auto max-w-7xl min-w-0 space-y-5 p-4 sm:p-6 pointer-coarse:[&_[data-slot=button]]:min-h-11 pointer-coarse:[&_[data-slot=button]]:min-w-11">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Analytics</h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Metrics and performance across your workspace
          </p>
        </div>
        {pulseLink}
      </div>

      <StatsCards />
      <RevenueChart />
    </div>
  );
}
