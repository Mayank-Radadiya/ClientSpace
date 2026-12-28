"use client";

import { cn } from "@/lib/utils";
import { formatCurrencyAmount } from "@/lib/analytics-format";

const STATUS_COLOR: Record<string, { text: string; bg: string }> = {
  draft: { text: "text-muted-foreground", bg: "bg-muted" },
  sent: { text: "text-warning", bg: "bg-warning-soft" },
  paid: { text: "text-success", bg: "bg-success-soft" },
  overdue: { text: "text-danger", bg: "bg-danger-soft" },
  cancelled: { text: "text-muted-foreground", bg: "bg-muted" },
};

type Invoice = {
  id: string;
  number: number;
  amountCents: number;
  currency: string;
  status: string;
  dueDate: Date | string | null;
};

type InvoicesTabProps = {
  clientId: string;
  query: { data?: Invoice[] | null; isLoading?: boolean };
};

export function InvoicesTab({ query }: InvoicesTabProps) {
  const invoices = query.data ?? [];

  if (query.isLoading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="bg-muted h-16 animate-pulse rounded-(--radius-panel)"
          />
        ))}
      </div>
    );
  }

  if (invoices.length === 0) {
    return (
      <div className="border-border bg-card flex flex-col items-center justify-center rounded-(--radius-panel) border py-16 shadow-(--shadow-panel)">
        <p className="text-muted-foreground text-sm font-medium">
          No invoices yet
        </p>
      </div>
    );
  }

  return (
    <div className="border-border bg-card overflow-x-auto rounded-(--radius-panel) border shadow-(--shadow-panel)">
      <table className="w-full">
        <thead>
          <tr className="border-border bg-muted/40 border-b">
            <th className="text-muted-foreground px-5 py-3 text-left text-xs font-medium">
              Invoice
            </th>
            <th className="text-muted-foreground px-5 py-3 text-left text-xs font-medium">
              Status
            </th>
            <th className="text-muted-foreground px-5 py-3 text-right text-xs font-medium">
              Amount
            </th>
            <th className="text-muted-foreground px-5 py-3 text-left text-xs font-medium">
              Due
            </th>
          </tr>
        </thead>
        <tbody>
          {invoices.map((inv) => {
            const s = STATUS_COLOR[inv.status] ?? {
              text: "text-muted-foreground",
              bg: "bg-muted",
            };
            const dueDateStr = inv.dueDate
              ? inv.dueDate instanceof Date
                ? inv.dueDate.toLocaleDateString()
                : new Date(inv.dueDate).toLocaleDateString()
              : "—";
            return (
              <tr
                key={inv.id}
                className="border-border transition-control hover:bg-muted/50 border-b last:border-b-0"
              >
                <td className="text-foreground px-5 py-3 font-mono text-xs font-medium tabular-nums">
                  INV-{String(inv.number).padStart(4, "0")}
                </td>
                <td className="px-5 py-3">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap capitalize",
                      s.text,
                      s.bg,
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className="size-1.5 shrink-0 rounded-full bg-current"
                    />
                    {inv.status}
                  </span>
                </td>
                <td className="text-foreground px-5 py-3 text-right text-sm font-medium tabular-nums">
                  {formatCurrencyAmount(inv.amountCents, inv.currency)}
                </td>
                <td className="text-muted-foreground px-5 py-3 text-xs tabular-nums">
                  {dueDateStr}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
