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
import { formatFileSize, inferFileKind } from "../utils/file-helpers";
import type { ProjectFile } from "../types";
import { ApprovalBadge } from "./FileMeta";

type FileRowProps = {
  projectId: string;
  file: ProjectFile;
  onDownload?: (storagePath: string, fileName: string) => void;
  onDelete?: (assetId: string, fileName: string) => void;
  onReplace?: (assetId: string) => void;
};

export function FileRow({
  projectId,
  file,
  onDownload,
  onDelete,
  onReplace,
}: FileRowProps) {
  const kind = inferFileKind(file.mimeType);

  return (
    <div className="group hover:bg-muted/40 flex items-center gap-3 border-b px-3 py-3 duration-(--duration-fast) last:border-b-0 motion-safe:transition-colors sm:gap-4 sm:px-4">
      <div className="bg-muted flex h-10 w-10 shrink-0 items-center justify-center rounded-lg">
        <FileTypeIcon kind={kind} />
      </div>

      <div className="min-w-0 flex-1">
        <Link
          href={`/projects/${projectId}/files/${file.id}`}
          className="block truncate text-sm font-medium hover:text-(--link) hover:underline"
        >
          {file.name}
        </Link>
        <div className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs tabular-nums">
          <span className="whitespace-nowrap">
            {formatFileSize(file.sizeBytes)}
          </span>
          {file.versionNumber !== null && (
            <span className="text-muted-foreground whitespace-nowrap">
              v{file.versionNumber}
            </span>
          )}
          <span className="text-muted-foreground whitespace-nowrap">
            <FileTimestamp value={file.updatedAt} />
          </span>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 lg:hidden">
          <FileTypeBadge kind={kind} />
          <ApprovalBadge status={file.approvalStatus} />
        </div>
      </div>

      <div className="hidden shrink-0 lg:flex lg:items-center lg:gap-2">
        <FileTypeBadge kind={kind} />
        <ApprovalBadge status={file.approvalStatus} />
      </div>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="size-8 shrink-0 pointer-coarse:size-11"
          >
            <MoreVertical className="h-4 w-4" />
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
  );
}
