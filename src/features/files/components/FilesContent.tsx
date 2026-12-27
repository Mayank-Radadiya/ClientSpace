"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { StatusFilter } from "../hooks/useFilesFilters";
import { FileCard } from "./FileCard";
import { FileRow } from "./FileRow";
import { FilesToolbar } from "./FilesToolbar";
import { RecentUploadsSection } from "./RecentUploadsSection";
import { FileListEmpty } from "./EmptyStates";
import { UploadDropzone } from "./UploadDropzone";
import type { ProjectFile } from "../types";
import type { TypeFilter } from "../utils/file-filtering";
import type { SortBy } from "../utils/file-sorting";
import type { UploadQueueItem } from "../hooks/useUploadManager";

type FilesContentProps = {
  projectId: string;
  files: ProjectFile[];
  recentFiles: ProjectFile[];
  query: string;
  onQueryChange: (q: string) => void;
  sortBy: SortBy;
  onSortChange: (s: SortBy) => void;
  viewMode: "list" | "grid";
  onViewChange: (v: "list" | "grid") => void;
  typeFilter: TypeFilter;
  statusFilter: StatusFilter;
  folderSelected: boolean;
  totalCount: number;
  // Upload
  uploadQueue: UploadQueueItem[];
  onFilesAdded?: (files: File[]) => void;
  onRetry: (id: string) => void;
  onRemove: (id: string) => void;
  // Download
  onDownload?: (storagePath: string, fileName: string) => void;
  onDelete?: (assetId: string, fileName: string) => void;
  onUploadClick?: () => void;
  onViewAll?: () => void;
  onReplace?: (assetId: string) => void;
  controls?: ReactNode;
  loading?: boolean;
  onRetryList?: () => void;
  onLoadMore?: () => void;
  isLoadingMore?: boolean;
  loadMoreFailed?: boolean;
};

export function FilesContent({
  projectId,
  files,
  recentFiles,
  query,
  onQueryChange,
  sortBy,
  onSortChange,
  viewMode,
  onViewChange,
  typeFilter,
  statusFilter,
  folderSelected,
  totalCount,
  uploadQueue,
  onFilesAdded,
  onRetry,
  onRemove,
  onDownload,
  onDelete,
  onUploadClick,
  onViewAll,
  onReplace,
  controls,
  loading,
  onRetryList,
  onLoadMore,
  isLoadingMore,
  loadMoreFailed,
}: FilesContentProps) {
  const hasFilters =
    query.trim().length > 0 || typeFilter !== "all" || statusFilter !== "all";

  return (
    <div className="flex min-w-0 flex-1 flex-col lg:min-h-0 lg:overflow-y-auto">
      <div className="flex min-w-0 flex-col gap-4 p-4 sm:p-6">
        {controls}
        {!loading && !onRetryList && (
          <RecentUploadsSection
            files={recentFiles}
            onViewAll={onViewAll}
            onDownload={onDownload}
          />
        )}

        {/* Toolbar */}
        <FilesToolbar
          query={query}
          onQueryChange={onQueryChange}
          sortBy={sortBy}
          onSortChange={onSortChange}
          viewMode={viewMode}
          onViewChange={onViewChange}
          totalCount={totalCount}
          filteredCount={files.length}
        />

        {/* File List / Grid */}
        <section id="view-all">
          {onRetryList ? (
            <div
              key="error"
              role="alert"
              className="space-y-2 rounded-lg border p-4"
            >
              <p>Could not load files.</p>
              <Button variant="outline" onClick={onRetryList}>
                Retry
              </Button>
            </div>
          ) : loading ? (
            <div
              key="loading"
              role="status"
              className="bg-card divide-y rounded-(--radius-panel) border"
            >
              <span className="sr-only">Loading files</span>
              {[0, 1, 2].map((row) => (
                <div key={row} className="flex items-center gap-3 p-3">
                  <Skeleton className="size-9" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <Skeleton className="h-4 w-1/2" />
                    <Skeleton className="h-3 w-24" />
                  </div>
                  <Skeleton className="h-5 w-16 rounded-full" />
                </div>
              ))}
            </div>
          ) : files.length === 0 ? (
            <FileListEmpty
              key="empty"
              hasFilters={hasFilters}
              folderSelected={folderSelected}
              onUploadClick={onUploadClick}
            />
          ) : viewMode === "list" ? (
            <div
              key="list"
              className="bg-card rounded-(--radius-panel) border shadow-(--shadow-panel)"
            >
              {files.map((file) => (
                <FileRow
                  projectId={projectId}
                  key={file.id}
                  file={file}
                  onDownload={onDownload}
                  onDelete={onDelete}
                  onReplace={onReplace}
                />
              ))}
            </div>
          ) : (
            <div
              key="grid"
              className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,170px),1fr))] gap-3"
            >
              {files.map((file) => (
                <FileCard
                  projectId={projectId}
                  key={file.id}
                  file={file}
                  onDownload={onDownload}
                  onDelete={onDelete}
                  onReplace={onReplace}
                />
              ))}
            </div>
          )}
        </section>
        {onLoadMore && (
          <div>
            {loadMoreFailed && (
              <p role="alert" className="mb-2 text-sm">
                Could not load more files.
              </p>
            )}
            <Button
              variant="outline"
              onClick={onLoadMore}
              disabled={isLoadingMore}
            >
              {isLoadingMore
                ? "Loading…"
                : loadMoreFailed
                  ? "Retry"
                  : "Load more files"}
            </Button>
          </div>
        )}

        {onFilesAdded && (
          <div id="upload-dropzone" className="mt-2">
            <UploadDropzone
              queue={uploadQueue}
              onFilesAdded={onFilesAdded}
              onRetry={onRetry}
              onRemove={onRemove}
            />
          </div>
        )}
      </div>
    </div>
  );
}
