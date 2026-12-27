"use client";

import Link from "next/link";
import {
  FolderKanban,
  FileText,
  CheckCircle2,
  Receipt,
  ChevronRight,
} from "lucide-react";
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
    <ul className="space-y-1 break-words tabular-nums">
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
    <div className="grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-4">
      {overview.map(({ label, icon: Icon, href, count, totals, empty }) => (
        <Link
          key={label}
          href={href}
          className="bg-card hover:bg-muted/40 focus-visible:outline-ring min-w-0 space-y-2 rounded-xl border p-3 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 sm:p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="bg-muted flex size-7 items-center justify-center rounded-md">
              <Icon aria-hidden="true" className="text-foreground size-4" />
            </div>
            <ChevronRight
              aria-hidden="true"
              className="text-muted-foreground size-4 shrink-0"
            />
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
