"use client";

import { FolderKanban, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";

type EmptyProjectsProps = {
  isFiltered?: boolean;
  onCreateClick?: () => void;
  onClearFilters?: () => void;
};

export function EmptyProjects({
  isFiltered,
  onCreateClick,
  onClearFilters,
}: EmptyProjectsProps) {
  return (
    <section className="bg-card flex min-h-64 flex-col items-center justify-center gap-3 rounded-(--radius-panel) border px-5 py-10 text-center shadow-(--shadow-panel)">
      <div className="bg-muted text-muted-foreground flex size-11 items-center justify-center rounded-lg border">
        <FolderKanban aria-hidden className="size-5" />
      </div>
      <div className="space-y-1">
        <h2 className="text-base font-semibold">
          {isFiltered ? "No projects match" : "No projects yet"}
        </h2>
        <p className="text-muted-foreground max-w-sm text-sm">
          {isFiltered
            ? "Try changing your search or clearing the filters."
            : "Create a project to track work, budgets, and deadlines."}
        </p>
      </div>
      {onClearFilters && (
        <Button type="button" variant="outline" onClick={onClearFilters}>
          Clear filters
        </Button>
      )}
      {onCreateClick && (
        <Button type="button" variant="outline" onClick={onCreateClick}>
          <Plus /> New project
        </Button>
      )}
    </section>
  );
}
