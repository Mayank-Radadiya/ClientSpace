import { BriefcaseBusiness, CircleDollarSign, Users } from "lucide-react";
import {
  formatCurrencyTotals,
  type CurrencyAmount,
} from "@/lib/analytics-format";

export function ClientsPremiumStats({
  stats,
  statFilter,
  setStatFilter,
}: {
  stats: {
    totalClients: number;
    activeProjects: number;
    outstandingByCurrency: CurrencyAmount[];
  };
  statFilter: string;
  setStatFilter: (filter: "all" | "has_projects" | "has_outstanding") => void;
}) {
  const cards = [
    {
      id: "all",
      label: "Total clients",
      value: stats.totalClients,
      icon: Users,
    },
    {
      id: "has_projects",
      label: "Active projects",
      value: stats.activeProjects,
      icon: BriefcaseBusiness,
    },
    {
      id: "has_outstanding",
      label: "Outstanding",
      value: formatCurrencyTotals(stats.outstandingByCurrency),
      icon: CircleDollarSign,
    },
  ] as const;

  return (
    <section
      className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3"
      aria-label="Client metrics"
    >
      {cards.map(({ id, label, value, icon: Icon }) => (
        <button
          key={id}
          type="button"
          data-interactive="true"
          aria-pressed={statFilter === id}
          onClick={() => setStatFilter(id)}
          className="border-border bg-card transition-control hover:border-border-strong focus-visible:ring-ring/70 focus-visible:ring-offset-background flex min-w-0 cursor-pointer items-center gap-2 rounded-(--radius-panel) border p-3 text-left shadow-(--shadow-panel) last:col-span-full hover:shadow-(--shadow-lift) focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none aria-pressed:border-(--accent-blue) motion-safe:active:scale-[0.99] sm:last:col-span-1 pointer-coarse:min-h-11"
        >
          <span className="bg-muted text-muted-foreground rounded-md p-2">
            <Icon className="size-4" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="text-muted-foreground block text-xs font-medium">
              {label}
            </span>
            <span className="block text-lg font-semibold break-words tabular-nums">
              {value}
            </span>
          </span>
        </button>
      ))}
    </section>
  );
}
