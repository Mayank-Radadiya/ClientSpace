"use client";

import { Search, ArrowUpDown, LayoutGrid, List } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { SortBy } from "../utils/file-sorting";

type FilesToolbarProps = {
  query: string;
  onQueryChange: (query: string) => void;
  sortBy: SortBy;
  onSortChange: (sort: SortBy) => void;
  viewMode: "list" | "grid";
  onViewChange: (view: "list" | "grid") => void;
  totalCount: number;
  filteredCount: number;
};

const sortOptions: { value: SortBy; label: string }[] = [
  { value: "date", label: "Date modified" },
  { value: "name", label: "Name" },
  { value: "size", label: "Size" },
];

export function FilesToolbar({
  query,
  onQueryChange,
  sortBy,
  onSortChange,
  viewMode,
  onViewChange,
  totalCount,
  filteredCount,
}: FilesToolbarProps) {
  return (
    <div className="bg-card flex flex-wrap items-center justify-between gap-2 rounded-(--radius-panel) border p-2 shadow-(--shadow-panel)">
      <div className="flex min-w-0 flex-[1_1_13rem] items-center gap-2">
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 z-10 h-4 w-4 -translate-y-1/2" />
          <Input
            type="search"
            aria-label="Search files"
            placeholder="Search files"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            className="w-full border-(--control) pl-9"
          />
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              aria-label="Sort files"
              className="gap-2"
            >
              <ArrowUpDown className="h-4 w-4" />
              <span className="hidden sm:inline">
                {sortOptions.find((o) => o.value === sortBy)?.label}
              </span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {sortOptions.map((option) => (
              <DropdownMenuItem
                key={option.value}
                onClick={() => onSortChange(option.value)}
                className={sortBy === option.value ? "bg-muted" : ""}
              >
                {option.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="flex items-center gap-2">
        <span className="text-muted-foreground mr-2 hidden text-sm lg:block">
          {filteredCount === totalCount
            ? `${totalCount} file${totalCount !== 1 ? "s" : ""}`
            : `${filteredCount} of ${totalCount}`}
        </span>

        <div className="flex rounded-md border">
          <Button
            variant={viewMode === "list" ? "secondary" : "ghost"}
            size="icon"
            className="size-8 rounded-r-none aria-pressed:bg-(--accent-blue-soft) aria-pressed:text-(--link) pointer-coarse:size-11"
            aria-pressed={viewMode === "list"}
            onClick={() => onViewChange("list")}
          >
            <List className="h-4 w-4" />
            <span className="sr-only">List view</span>
          </Button>
          <Button
            variant={viewMode === "grid" ? "secondary" : "ghost"}
            size="icon"
            className="size-8 rounded-l-none aria-pressed:bg-(--accent-blue-soft) aria-pressed:text-(--link) pointer-coarse:size-11"
            aria-pressed={viewMode === "grid"}
            onClick={() => onViewChange("grid")}
          >
            <LayoutGrid className="h-4 w-4" />
            <span className="sr-only">Grid view</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
