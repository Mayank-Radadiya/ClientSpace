"use client";

import { LayoutGrid, List, Download, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatCents } from "../utils/formatters";

type ClientsHeaderProps = {
  view: "grid" | "list";
  setView: (view: "grid" | "list") => void;
  search: string;
  setSearch: (s: string) => void;
  onAddClient: () => void;
  onExport: () => void;
  exportDisabled: boolean;
  selectedCount: number;
  role: "owner" | "admin" | "member" | "client";
  stats: {
    totalClients: number;
    activeClients: number;
    outstandingInvoicesCents: number;
  };
};

export function ClientsHeader({
  view,
  setView,
  search,
  setSearch,
  onAddClient,
  onExport,
  exportDisabled,
  selectedCount,
  role,
  stats,
}: ClientsHeaderProps) {
  const canManage = role === "owner" || role === "admin";

  return (
    <header className="mb-6">
      {/* Title row */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[44px] leading-none font-extrabold tracking-[-0.02em] text-[#0D0D14] dark:text-[#F2F2F5]">
            Clients
          </h1>
          <p className="mt-2 text-[13px] text-[#6B6B7E] tabular-nums">
            {String(stats.totalClients).padStart(2, "0")} clients ·{" "}
            {String(stats.activeClients).padStart(2, "0")} active ·{" "}
            {formatCents(stats.outstandingInvoicesCents)} outstanding
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Export */}
          {canManage && (
            <button
              type="button"
              onClick={onExport}
              disabled={exportDisabled}
              aria-label={
                selectedCount > 0
                  ? "Export selected clients as CSV"
                  : "Export filtered clients as CSV"
              }
              className="flex h-9 items-center gap-1.5 rounded-full border border-[rgba(0,0,0,0.12)] bg-transparent px-4 text-[11px] tracking-wide text-[#6B6B7E] transition-colors hover:bg-black/5 hover:text-[#0D0D14] disabled:opacity-50 dark:border-[rgba(255,255,255,0.12)] dark:hover:bg-white/5 dark:hover:text-[#F2F2F5]"
            >
              {selectedCount > 0 ? "Export selected" : "Export CSV"}{" "}
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}

          {/* Add Client — primary CTA */}
          {canManage && (
            <button
              id="add-client-btn"
              onClick={onAddClient}
              className="group relative ml-4 flex h-9 items-center gap-2 overflow-hidden rounded-[10px] bg-[#3B6FEF] px-4 text-[11px] font-bold tracking-[0.12em] text-white uppercase shadow-[0_4px_14px_rgba(79,127,255,0.2)] transition-all hover:bg-[#2B5FDF] active:scale-95 dark:bg-[#4F7FFF] dark:hover:bg-[#6B95FF]"
            >
              <Plus className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-[2px]" />
              <span className="relative z-10">Add Client</span>
            </button>
          )}
        </div>
      </div>

      {/* Search + View toggle row */}
      <div className="flex items-center gap-3">
        {/* Search */}
        <div className="group relative max-w-sm flex-1">
          <svg
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#6B6B7E] transition-colors group-focus-within:text-[#3B6FEF] dark:group-focus-within:text-[#4F7FFF]"
            viewBox="0 0 16 16"
            fill="none"
          >
            <path
              d="M7 13A6 6 0 1 0 7 1a6 6 0 0 0 0 12zM13 13l2 2"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
          <input
            id="client-search"
            aria-label="Search clients"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search clients..."
            className="h-[42px] w-full rounded-[10px] border border-[rgba(0,0,0,0.10)] bg-white pr-14 pl-9 text-[13px] text-[#0D0D14] placeholder-[#6B6B7E] shadow-[inset_0_1px_3px_rgba(0,0,0,0.06)] transition-all duration-150 outline-none focus:border-[#4F7FFF] focus:ring-[3px] focus:ring-[rgba(79,127,255,0.15)] dark:border-[rgba(255,255,255,0.08)] dark:bg-[rgba(255,255,255,0.05)] dark:text-[#F2F2F5] dark:shadow-none"
          />
          {!search && (
            <div className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[#6B6B7E] transition-opacity group-focus-within:opacity-0">
              <span className="rounded-[4px] border border-[rgba(0,0,0,0.1)] bg-black/5 px-1.5 py-0.5 text-[10px] font-bold dark:border-[rgba(255,255,255,0.1)] dark:bg-white/5">
                ⌘K
              </span>
            </div>
          )}
          {search && (
            <button
              aria-label="Clear client search"
              onClick={() => setSearch("")}
              className="absolute top-1/2 right-2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-[#6B6B7E] transition-colors hover:bg-black/5 hover:text-[#0D0D14] dark:hover:bg-white/5 dark:hover:text-[#F2F2F5]"
            >
              <svg className="h-3.5 w-3.5" viewBox="0 0 14 14" fill="none">
                <path
                  d="M2 2l10 10M12 2L2 12"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          )}
        </div>

        <div className="border-border bg-muted/50 ml-auto flex items-center gap-1 rounded-xl border p-1">
          <button
            id="view-grid-btn"
            onClick={() => setView("grid")}
            className={cn(
              "flex h-8 w-8 items-center justify-center rounded-lg transition-all duration-150",
              view === "grid"
                ? "bg-[rgba(79,127,255,0.15)] text-[#4F7FFF]"
                : "text-muted-foreground hover:text-foreground",
            )}
            aria-label="Grid view"
            aria-pressed={view === "grid"}
          >
            <LayoutGrid className="h-4 w-4" />
          </button>
          <button
            id="view-list-btn"
            onClick={() => setView("list")}
            className={cn(
              "flex h-8 w-8 items-center justify-center rounded-lg transition-all duration-150",
              view === "list"
                ? "bg-[rgba(79,127,255,0.15)] text-[#4F7FFF]"
                : "text-muted-foreground hover:text-foreground",
            )}
            aria-label="List view"
            aria-pressed={view === "list"}
          >
            <List className="h-4 w-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
