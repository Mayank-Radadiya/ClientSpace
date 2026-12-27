"use client";
// src/features/projects/components/tabs/InvoicesTab.tsx
// Invoices list for a project with status badges and totals.

import { useMemo } from "react";
import { motion } from "motion/react";
import { DollarSign, ExternalLink, Loader2 } from "lucide-react";
import { trpc } from "@/trpc/client";
import { cn } from "@/lib/utils";

const STATUS_STYLES = {
  draft: {
    bg: "bg-muted",
    text: "text-muted-foreground",
    label: "Draft",
  },
  sent: {
    bg: "bg-warning-soft",
    text: "text-warning",
    label: "Sent",
  },
  paid: {
    bg: "bg-success-soft",
    text: "text-success",
    label: "Paid",
  },
  overdue: {
    bg: "bg-danger-soft",
    text: "text-danger",
    label: "Overdue",
  },
} as const;

interface InvoicesTabProps {
  projectId: string;
  currency?: string;
}

export function InvoicesTab({ projectId, currency = "USD" }: InvoicesTabProps) {
  const { data, isLoading } = trpc.invoices.list.useQuery(
    { projectId },
    { staleTime: Infinity, gcTime: 10 * 60 * 1000 },
  );

  const invoices = useMemo(() => data?.items ?? [], [data?.items]);

  const totals = useMemo(() => {
    const total = invoices.reduce((s, i) => s + i.amountCents, 0);
    const paid = invoices
      .filter((i) => i.status === "paid")
      .reduce((s, i) => s + i.amountCents, 0);
    const overdue = invoices
      .filter((i) => i.status === "overdue")
      .reduce((s, i) => s + i.amountCents, 0);
    return { total, paid, outstanding: total - paid, overdue };
  }, [invoices]);

  const fmt = (cents: number) =>
    new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      minimumFractionDigits: 0,
    }).format(cents / 100);

  if (isLoading) {
    return (
      <div className="text-muted-foreground flex items-center justify-center py-24">
        <Loader2 size={18} className="animate-spin" />
      </div>
    );
  }

  if (invoices.length === 0) {
    return (
      <div className="text-muted-foreground flex flex-col items-center justify-center gap-3 py-24">
        <DollarSign size={32} className="opacity-30" />
        <p className="text-sm">No invoices for this project.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Summary chips */}
      <div className="flex flex-wrap gap-3">
        {[
          {
            label: "Total",
            value: fmt(totals.total),
            color: "text-foreground",
          },
          { label: "Paid", value: fmt(totals.paid), color: "text-success" },
          {
            label: "Outstanding",
            value: fmt(totals.outstanding),
            color: "text-warning",
          },
          ...(totals.overdue > 0
            ? [
                {
                  label: "Overdue",
                  value: fmt(totals.overdue),
                  color: "text-danger",
                },
              ]
            : []),
        ].map((chip) => (
          <div
            key={chip.label}
            className="border-border bg-card flex flex-col rounded-xl border px-4 py-2.5 shadow-(--shadow-panel)"
          >
            <span className="text-muted-foreground text-xs">{chip.label}</span>
            <span
              className={cn("text-base font-semibold tabular-nums", chip.color)}
            >
              {chip.value}
            </span>
          </div>
        ))}
      </div>

      {/* Table */}
      <div className="border-border overflow-x-auto rounded-xl border">
        <table className="w-full text-sm" aria-label="Project invoices">
          <thead>
            <tr className="border-border bg-muted/50 border-b">
              {["#", "Status", "Due", "Amount", ""].map((h) => (
                <th
                  key={h}
                  className="text-muted-foreground px-4 py-2.5 text-left text-xs font-medium"
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-border divide-y">
            {invoices.map((inv, i) => {
              const st = STATUS_STYLES[inv.status];
              return (
                <motion.tr
                  key={inv.id}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: i * 0.04 }}
                  className="hover:bg-muted/30 transition-colors"
                >
                  <td className="text-foreground px-4 py-3 tabular-nums">
                    #{inv.number}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium",
                        st.bg,
                        st.text,
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className="size-1.5 rounded-full bg-current"
                      />
                      {st.label}
                    </span>
                  </td>
                  <td className="text-muted-foreground px-4 py-3">
                    {inv.dueDate
                      ? new Date(inv.dueDate).toLocaleDateString("en-US", {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                        })
                      : "—"}
                  </td>
                  <td className="text-foreground px-4 py-3 font-medium tabular-nums">
                    {fmt(inv.amountCents)}
                  </td>
                  <td className="px-4 py-3">
                    {inv.pdfUrl && (
                      <a
                        href={inv.pdfUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary focus-visible:ring-ring inline-flex items-center gap-1 text-xs hover:underline focus-visible:ring-1 focus-visible:outline-none"
                        aria-label={`View invoice #${inv.number} PDF`}
                      >
                        PDF <ExternalLink size={11} />
                      </a>
                    )}
                  </td>
                </motion.tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
