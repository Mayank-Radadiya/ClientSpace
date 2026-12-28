"use client";

import { Download, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  formatCurrencyTotals,
  type CurrencyAmount,
} from "@/lib/analytics-format";

export function ClientsHeader({
  onAddClient,
  onExport,
  exportDisabled,
  selectedCount,
  canManage,
  stats,
}: {
  onAddClient: () => void;
  onExport: () => void;
  exportDisabled: boolean;
  selectedCount: number;
  canManage: boolean;
  stats: {
    totalClients: number;
    activeClients: number;
    outstandingByCurrency: CurrencyAmount[];
  };
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Clients</h1>
        <p className="text-muted-foreground mt-1 text-sm tabular-nums">
          {stats.totalClients} {stats.totalClients === 1 ? "client" : "clients"}{" "}
          · {stats.activeClients} active
          {stats.outstandingByCurrency.length > 0 && (
            <>
              {" "}
              · {formatCurrencyTotals(stats.outstandingByCurrency)} outstanding
            </>
          )}
        </p>
      </div>
      {canManage && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            className="border-control pointer-coarse:min-h-11"
            variant="outline"
            onClick={onExport}
            disabled={exportDisabled}
            aria-label={
              selectedCount
                ? "Export selected clients as CSV"
                : "Export filtered clients as CSV"
            }
          >
            <Download aria-hidden="true" />{" "}
            {selectedCount ? "Export selected" : "Export CSV"}
          </Button>
          <Button
            className="pointer-coarse:min-h-11"
            id="add-client-btn"
            aria-haspopup="dialog"
            aria-label="Add Client"
            onClick={onAddClient}
          >
            <Plus aria-hidden="true" /> Add client
          </Button>
        </div>
      )}
    </header>
  );
}
