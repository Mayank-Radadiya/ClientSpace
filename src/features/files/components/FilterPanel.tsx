"use client";

import {
  FileIcon,
  FileImage,
  FileText,
  FileSpreadsheet,
  Presentation,
  Film,
  Archive,
  Folder,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { TypeFilter } from "../utils/file-filtering";

type FilterPanelProps = {
  selectedType: TypeFilter;
  onTypeChange: (type: TypeFilter) => void;
  typeCounts?: Record<TypeFilter, number>;
};

const typeFilters: {
  value: TypeFilter;
  label: string;
  icon: typeof FileIcon;
}[] = [
  { value: "all", label: "All files", icon: Folder },
  { value: "image", label: "Images", icon: FileImage },
  { value: "pdf", label: "PDFs", icon: FileText },
  { value: "doc", label: "Documents", icon: FileText },
  { value: "spreadsheet", label: "Spreadsheets", icon: FileSpreadsheet },
  { value: "presentation", label: "Presentations", icon: Presentation },
  { value: "media", label: "Media", icon: Film },
  { value: "archive", label: "Archives", icon: Archive },
];

export function FilterPanel({
  selectedType,
  onTypeChange,
  typeCounts,
}: FilterPanelProps) {
  return (
    <div className="min-w-0">
      <h3 className="text-muted-foreground mb-1 px-1 text-xs font-medium">
        File type
      </h3>
      <div className="flex flex-wrap gap-1 p-0.5 lg:flex-col">
        {typeFilters.map((filter) => {
          const Icon = filter.icon;
          const count = typeCounts?.[filter.value];
          const isSelected = selectedType === filter.value;

          return (
            <button
              key={filter.value}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onTypeChange(filter.value)}
              className={cn(
                "group focus-visible:ring-ring/70 focus-visible:ring-offset-background flex min-h-8 shrink-0 cursor-pointer items-center justify-between gap-2 rounded-md border-l-2 border-transparent px-2 text-sm whitespace-nowrap duration-(--duration-fast) ease-(--ease-out-quart) focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none motion-safe:transition-[background-color,border-color] pointer-coarse:min-h-11",
                isSelected
                  ? "border-(--accent-blue) bg-(--accent-blue-soft) font-medium text-(--link)"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <div className="flex items-center gap-3">
                <Icon
                  className={cn(
                    "h-4 w-4",
                    isSelected
                      ? "text-primary"
                      : "text-muted-foreground group-hover:text-foreground",
                  )}
                />
                <span>{filter.label}</span>
              </div>
              {count !== undefined && (
                <span
                  className={cn(
                    "text-xs tabular-nums",
                    isSelected ? "text-(--link)" : "text-muted-foreground",
                  )}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
