import { BriefcaseBusiness, CircleDollarSign, Users } from "lucide-react";
import { formatCents } from "../utils/formatters";

export function ClientsPremiumStats({
  stats,
  statFilter,
  setStatFilter,
}: {
  stats: {
    totalClients: number;
    activeProjects: number;
    outstandingInvoicesCents: number;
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
      value: formatCents(stats.outstandingInvoicesCents),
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
          className="border-border bg-card transition-control hover:border-border-strong flex min-w-0 items-center gap-2 rounded-(--radius-panel) border p-3 text-left shadow-(--shadow-panel) last:col-span-full hover:shadow-(--shadow-lift) aria-pressed:border-(--accent-blue) sm:last:col-span-1"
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
