"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { AnimatePresence, motion } from "motion/react";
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
  const hasFilters = query.trim().length > 0 || typeFilter !== "all";

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="flex flex-col gap-4 p-6">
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
          <AnimatePresence mode="wait">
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
              <p
                key="loading"
                role="status"
                className="text-muted-foreground p-4 text-sm"
              >
                Loading files…
              </p>
            ) : files.length === 0 ? (
              <FileListEmpty
                key="empty"
                hasFilters={hasFilters}
                onUploadClick={onUploadClick}
              />
            ) : viewMode === "list" ? (
              <motion.div
                key="list"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
                className="rounded-xl border"
              >
                {files.map((file, index) => (
                  <FileRow
                    projectId={projectId}
                    key={file.id}
                    file={file}
                    index={index}
                    onDownload={onDownload}
                    onDelete={onDelete}
                    onReplace={onReplace}
                  />
                ))}
              </motion.div>
            ) : (
              <motion.div
                key="grid"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
                className="grid grid-cols-2 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
              >
                {files.map((file, index) => (
                  <FileCard
                    projectId={projectId}
                    key={file.id}
                    file={file}
                    index={index}
                    onDownload={onDownload}
                    onDelete={onDelete}
                    onReplace={onReplace}
                  />
                ))}
              </motion.div>
            )}
          </AnimatePresence>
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
