"use client";

import { Download, MoreVertical, Trash2 } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { FileTimestamp } from "./FileTimestamp";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FileTypeBadge } from "./FileTypeBadge";
import { FileTypeIcon } from "./FileTypeIcon";
import { ApprovalBadge } from "./FileMeta";
import { formatFileSize, inferFileKind } from "../utils/file-helpers";
import type { ProjectFile } from "../types";

type FileCardProps = {
  projectId: string;
  file: ProjectFile;
  onDownload?: (storagePath: string, fileName: string) => void;
  onDelete?: (assetId: string, fileName: string) => void;
  onReplace?: (assetId: string) => void;
};

export function FileCard({
  projectId,
  file,
  onDownload,
  onDelete,
  onReplace,
}: FileCardProps) {
  const kind = inferFileKind(file.mimeType);

  return (
    <div
      data-interactive="true"
      className="group bg-card relative flex min-w-0 flex-col rounded-(--radius-panel) border p-3 shadow-(--shadow-panel) duration-(--duration-base) ease-(--ease-out-quart) hover:border-(--border-strong) hover:shadow-(--shadow-lift) motion-safe:transition-[transform,border-color,box-shadow] motion-safe:hover:-translate-y-0.5"
    >
      <div className="mb-3 flex items-start justify-between">
        <div className="bg-muted flex h-12 w-12 items-center justify-center rounded-xl">
          <FileTypeIcon kind={kind} />
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="size-8 transition-opacity pointer-coarse:size-11"
            >
              <MoreVertical className="h-3.5 w-3.5" />
              <span className="sr-only">File actions</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-40">
            {file.storagePath && onDownload && (
              <DropdownMenuItem
                onClick={() => onDownload(file.storagePath!, file.name)}
              >
                <Download className="mr-2 h-4 w-4" />
                Download
              </DropdownMenuItem>
            )}
            {onReplace && (
              <DropdownMenuItem onSelect={() => onReplace(file.id)}>
                Upload new version
              </DropdownMenuItem>
            )}
            {onDelete && (
              <>
                {file.storagePath && <DropdownMenuSeparator />}
                <DropdownMenuItem
                  onClick={() => onDelete(file.id, file.name)}
                  className="text-destructive focus:text-destructive"
                >
                  <Trash2 className="mr-2 h-4 w-4" />
                  Delete
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <Link
        href={`/projects/${projectId}/files/${file.id}`}
        className="mb-1 line-clamp-2 text-sm leading-snug font-medium hover:underline"
      >
        {file.name}
      </Link>

      <div className="text-muted-foreground mt-auto flex items-center justify-between pt-2 text-xs">
        <span>{formatFileSize(file.sizeBytes)}</span>
        <FileTimestamp value={file.updatedAt} />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <ApprovalBadge status={file.approvalStatus} />
        <FileTypeBadge kind={kind} />
      </div>
    </div>
  );
}
