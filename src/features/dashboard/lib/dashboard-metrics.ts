import {
  formatCurrencyTotals,
  type AnalyticsStats,
} from "@/lib/analytics-format";

export function getDashboardMetrics(stats: AnalyticsStats) {
  return [
    {
      key: "paid",
      label: "Paid invoice amount",
      value: formatCurrencyTotals(stats.revenueByCurrency),
      sub: "By invoice currency",
    },
    {
      key: "outstanding",
      label: "Draft and sent invoice amount",
      value: formatCurrencyTotals(stats.outstandingByCurrency),
      sub: "By invoice currency",
    },
    {
      key: "projects",
      label: "Active projects",
      value: stats.activeProjects,
      sub: "Non-archived projects",
    },
    {
      key: "clients",
      label: "Active clients",
      value: stats.activeClients,
      sub: "Current organization",
    },
  ] as const;
}

export function summarizeRecentProjectStatuses(
  projects: readonly { status: string }[],
) {
  const counts = new Map<string, number>();
  for (const { status } of projects) {
    counts.set(status, (counts.get(status) ?? 0) + 1);
  }

  return {
    scopeLabel: `Status of ${projects.length} recent ${projects.length === 1 ? "project" : "projects"}`,
    slices: Array.from(counts, ([name, value]) => ({ name, value })),
  };
}
