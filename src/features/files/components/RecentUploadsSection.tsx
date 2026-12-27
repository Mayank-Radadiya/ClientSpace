"use client";

import { Clock, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FileTimestamp } from "./FileTimestamp";
import { FileTypeIcon } from "./FileTypeIcon";
import { formatFileSize, inferFileKind } from "../utils/file-helpers";
import { EmptyState } from "./EmptyStates";
import type { ProjectFile } from "../types";

type RecentUploadsSectionProps = {
  files: ProjectFile[];
  onDownload?: (storagePath: string, fileName: string) => void;
  onViewAll?: () => void;
};

export function RecentUploadsSection({
  files,
  onDownload,
  onViewAll,
}: RecentUploadsSectionProps) {
  if (files.length === 0) {
    return (
      <div className="bg-card rounded-(--radius-panel) border p-4 shadow-(--shadow-panel)">
        <div className="mb-4 flex items-center gap-2">
          <Clock className="text-muted-foreground h-4 w-4" />
          <h3 className="text-sm font-semibold">Recent uploads</h3>
        </div>
        <EmptyState type="no-recent" />
      </div>
    );
  }

  return (
    <div className="bg-card rounded-(--radius-panel) border shadow-(--shadow-panel)">
      <div className="flex items-center justify-between border-b px-4 py-3">
        <div className="flex items-center gap-2">
          <Clock className="text-muted-foreground h-4 w-4" />
          <h3 className="text-sm font-semibold">Recent uploads</h3>
        </div>
        {onViewAll && (
          <Button variant="ghost" size="sm" onClick={onViewAll}>
            View all
          </Button>
        )}
      </div>

      <div className="divide-y">
        {files.slice(0, 5).map((file) => {
          const kind = inferFileKind(file.mimeType);

          return (
            <div
              key={file.id}
              className="group hover:bg-muted/50 flex items-center gap-3 px-4 py-2.5 transition-colors"
            >
              <div className="bg-muted flex h-8 w-8 shrink-0 items-center justify-center rounded-md">
                <FileTypeIcon kind={kind} />
              </div>

              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{file.name}</p>
                <p className="text-muted-foreground text-xs">
                  {formatFileSize(file.sizeBytes)} ·{" "}
                  <FileTimestamp value={file.updatedAt} />
                </p>
              </div>

              {file.storagePath && onDownload && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8 pointer-coarse:size-11"
                  onClick={() => onDownload(file.storagePath!, file.name)}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span className="sr-only">Download</span>
                </Button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
