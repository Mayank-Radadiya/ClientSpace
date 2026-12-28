import { LayoutGrid, List, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import type { ClientDisplayStatus, ClientSortOption } from "../client.types";
import { statusLabel } from "../utils/formatters";

const SORT_OPTIONS = {
  last_activity_desc: "Latest activity",
  last_activity_asc: "Oldest activity",
  name_asc: "Name A–Z",
  name_desc: "Name Z–A",
  revenue_desc: "Highest revenue",
  outstanding_desc: "Highest outstanding",
} satisfies Record<ClientSortOption, string>;

function isClientSort(value: string | null): value is ClientSortOption {
  return value !== null && Object.hasOwn(SORT_OPTIONS, value);
}

export function ClientsFilterBar({
  counts,
  statusFilter,
  setStatusFilter,
  totalFiltered,
  sort,
  setSort,
  sortCurrency,
  sortCurrencies,
  setSortCurrency,
  search,
  setSearch,
  view,
  setView,
}: {
  counts: Record<ClientDisplayStatus | "all", number>;
  statusFilter: string;
  setStatusFilter: (status: ClientDisplayStatus | "all") => void;
  totalFiltered: number;
  sort: ClientSortOption;
  setSort: (sort: ClientSortOption) => void;
  sortCurrency?: string;
  sortCurrencies: string[];
  setSortCurrency: (currency: string) => void;
  search: string;
  setSearch: (value: string) => void;
  view: "grid" | "list";
  setView: (view: "grid" | "list") => void;
}) {
  return (
    <section
      aria-label="Client filters"
      className="bg-card border-border space-y-3 rounded-(--radius-panel) border p-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-[1_1_12rem]">
          <Search
            className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2"
            aria-hidden="true"
          />
          <Input
            id="client-search"
            aria-label="Search clients"
            type="search"
            placeholder="Search clients…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="border-control bg-background pr-12 pl-9 pointer-coarse:min-h-11 [&::-webkit-search-cancel-button]:hidden"
          />
          {search && (
            <Button
              variant="ghost"
              size="icon"
              aria-label="Clear client search"
              onClick={() => setSearch("")}
              className="absolute top-1/2 right-0 -translate-y-1/2 pointer-coarse:size-11"
            >
              <X aria-hidden="true" />
            </Button>
          )}
        </div>
        <Select
          value={sort}
          onValueChange={(value) => {
            if (isClientSort(value)) setSort(value);
          }}
        >
          <SelectTrigger
            aria-label="Sort clients"
            className="border-control bg-background w-auto min-w-36 pointer-coarse:min-h-11"
          >
            {" "}
            {SORT_OPTIONS[sort]}
          </SelectTrigger>
          <SelectContent>
            {Object.entries(SORT_OPTIONS).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {sortCurrencies.length > 1 && (
          <Select
            value={sortCurrency}
            onValueChange={(currency) => {
              if (currency) setSortCurrency(currency);
            }}
          >
            <SelectTrigger
              aria-label="Currency for sorting clients"
              className="border-control bg-background w-auto pointer-coarse:min-h-11"
            >
              {sortCurrency}
            </SelectTrigger>
            <SelectContent>
              {sortCurrencies.map((currency) => (
                <SelectItem key={currency} value={currency}>
                  {currency}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <div
          role="group"
          aria-label="Client view"
          className="border-control flex gap-0.5 rounded-lg border p-0.5"
        >
          {(
            [
              { mode: "grid", label: "Grid view", icon: LayoutGrid },
              { mode: "list", label: "List view", icon: List },
            ] as const
          ).map(({ mode, label, icon: Icon }) => (
            <Button
              key={mode}
              id={`view-${mode}-btn`}
              variant="ghost"
              size="icon-sm"
              onClick={() => setView(mode)}
              aria-label={label}
              aria-pressed={view === mode}
              className="aria-pressed:bg-(--accent-blue-soft) aria-pressed:text-(--accent-blue) pointer-coarse:size-11"
            >
              <Icon aria-hidden="true" />
            </Button>
          ))}
        </div>
      </div>
      <div className="border-border flex flex-wrap items-center justify-between gap-2 border-t pt-2">
        <div
          role="group"
          aria-label="Client status"
          className="flex flex-wrap gap-1"
        >
          {(["all", "active", "inactive", "pending", "archived"] as const).map(
            (status) => (
              <Button
                key={status}
                variant="ghost"
                size="sm"
                aria-pressed={statusFilter === status}
                onClick={() => setStatusFilter(status)}
                className="gap-1.5 aria-pressed:bg-(--accent-blue-soft) aria-pressed:text-(--accent-blue) pointer-coarse:min-h-11"
              >
                {status === "all" ? "All" : statusLabel(status)}
                <span className="text-xs tabular-nums">{counts[status]}</span>
              </Button>
            ),
          )}
        </div>
        <span
          className="text-muted-foreground text-xs tabular-nums"
          aria-live="polite"
        >
          {totalFiltered === counts.all
            ? totalFiltered
            : `${totalFiltered} of ${counts.all}`}{" "}
          {counts.all === 1 ? "client" : "clients"}
        </span>
      </div>
    </section>
  );
}
