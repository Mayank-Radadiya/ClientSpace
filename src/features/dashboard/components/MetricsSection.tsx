// src/features/dashboard/components/MetricsSection.tsx
// Dashboard metrics overview - displays key stats in a grid

"use client";

import { DollarSign, FolderKanban, FileText, Upload } from "lucide-react";
import { StatCard } from "@/components/ui/stat-card";

import { formatCurrencyTotals } from "@/lib/analytics-format";
import type { RouterOutputs } from "@/trpc/client";

interface MetricsSectionProps {
  metrics: RouterOutputs["dashboard"]["getMetrics"];
  loading?: boolean;
}

export function MetricsSection({
  metrics,
  loading = false,
}: MetricsSectionProps) {
  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      <StatCard
        title="Revenue"
        value={formatCurrencyTotals(metrics.revenue.byCurrency)}
        description="Current month"
        icon={DollarSign}
        loading={loading}
      />

      <StatCard
        title="Active Projects"
        value={metrics.projects.active}
        description={`${metrics.projects.total} total projects`}
        icon={FolderKanban}
        loading={loading}
      />

      <StatCard
        title="Pending Invoices"
        value={metrics.invoices.pendingCount}
        description={formatCurrencyTotals(metrics.invoices.pendingByCurrency)}
        trend={metrics.invoices.pendingCount > 0 ? "neutral" : "up"}
        icon={FileText}
        loading={loading}
      />

      <StatCard
        title="Files"
        value={metrics.files.total}
        description={`${metrics.files.thisMonth} uploaded this month`}
        icon={Upload}
        loading={loading}
      />
    </div>
  );
}
