"use client";

import { Button } from "@/components/ui/button";
import { FolderOpen, SearchX, UploadCloud } from "lucide-react";

type EmptyStateProps = {
  type: "no-files" | "no-results" | "no-recent" | "empty-folder";
  onUploadClick?: () => void;
};

const stateConfig = {
  "no-files": {
    icon: FolderOpen,
    title: "No files yet",
    description: "Upload your first deliverable to get started",
    action: { label: "Upload files", show: true },
  },
  "no-results": {
    icon: SearchX,
    title: "No matching files",
    description: "Try adjusting your search or filters",
    action: { label: "", show: false },
  },
  "no-recent": {
    icon: UploadCloud,
    title: "No recent uploads",
    description: "Files you upload will appear here",
    action: { label: "", show: false },
  },
  "empty-folder": {
    icon: FolderOpen,
    title: "This folder is empty",
    description: "Files uploaded to this folder will appear here.",
    action: { label: "Upload files", show: true },
  },
};

export function EmptyState({ type, onUploadClick }: EmptyStateProps) {
  const config = stateConfig[type];
  const Icon = config.icon;

  return (
    <div className="flex flex-col items-center justify-center px-4 py-8 text-center">
      <div className="bg-muted mb-3 flex size-10 items-center justify-center rounded-lg border">
        <Icon className="text-muted-foreground size-5" strokeWidth={1.5} />
      </div>
      <p className="text-sm font-semibold">{config.title}</p>
      <p className="text-muted-foreground mt-1.5 max-w-xs text-sm leading-relaxed">
        {config.description}
      </p>
      {config.action.show && onUploadClick && (
        <Button variant="outline" className="mt-3" onClick={onUploadClick}>
          {config.action.label}
        </Button>
      )}
    </div>
  );
}

export function FileListEmpty({
  hasFilters,
  folderSelected,
  onUploadClick,
}: {
  hasFilters: boolean;
  folderSelected: boolean;
  onUploadClick?: () => void;
}) {
  return (
    <div className="bg-card rounded-(--radius-panel) border shadow-(--shadow-panel)">
      <EmptyState
        type={
          hasFilters
            ? "no-results"
            : folderSelected
              ? "empty-folder"
              : "no-files"
        }
        onUploadClick={onUploadClick}
      />
    </div>
  );
}
