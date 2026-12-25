"use client";

import Link from "next/link";
import { FolderKanban, FileText, CheckCircle2, Receipt } from "lucide-react";
import { formatCents } from "@/features/invoices/schemas";
import type { CurrencyTotal } from "@/features/portal/lib/currency";

interface OverviewCards {
  activeProjects: number;
  pendingInvoices: number;
  completedMilestones: number;
  openTotals: CurrencyTotal[];
  paidTotals: CurrencyTotal[];
}

function InvoiceTotals({ totals }: { totals: CurrencyTotal[] }) {
  return (
    <ul className="space-y-1 tabular-nums">
      {totals.map(({ currency, cents }) => (
        <li key={currency} className="flex flex-wrap items-baseline gap-x-2">
          <span className="font-semibold">{formatCents(cents, currency)}</span>
          <span className="text-muted-foreground text-xs">{currency}</span>
        </li>
      ))}
    </ul>
  );
}

export function PortalDashboardClient({ cards }: { cards: OverviewCards }) {
  const overview = [
    {
      label: "Active projects",
      icon: FolderKanban,
      href: "/portal/projects",
      count: cards.activeProjects,
    },
    {
      label: "Pending invoices",
      icon: FileText,
      href: "/portal/invoices",
      count: cards.pendingInvoices,
      totals: cards.openTotals,
    },
    {
      label: "Milestones done",
      icon: CheckCircle2,
      href: "/portal/projects",
      count: cards.completedMilestones,
    },
    {
      label: "Total paid",
      icon: Receipt,
      href: "/portal/invoices",
      totals: cards.paidTotals,
      empty: "No paid invoices",
    },
  ];

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {overview.map(({ label, icon: Icon, href, count, totals, empty }) => (
        <Link
          key={label}
          href={href}
          className="bg-card hover:border-primary/40 min-w-0 space-y-2 rounded-xl border p-4 transition-colors"
        >
          <div className="bg-primary/10 flex h-9 w-9 items-center justify-center rounded-lg">
            <Icon aria-hidden="true" className="text-primary h-4 w-4" />
          </div>
          <p className="text-muted-foreground text-sm">{label}</p>
          {count !== undefined && (
            <p className="text-2xl font-semibold tracking-tight tabular-nums">
              {count}
            </p>
          )}
          {totals?.length ? (
            <InvoiceTotals totals={totals} />
          ) : (
            empty && <p className="text-muted-foreground text-sm">{empty}</p>
          )}
        </Link>
      ))}
    </div>
  );
}
