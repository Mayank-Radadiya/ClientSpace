"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { trpc } from "@/lib/trpc/client";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";

// Components
import { FilesSidebar } from "./FilesSidebar";
import { FilesContent } from "./FilesContent";
import { DeleteFileDialog } from "./DeleteFileDialog";

// Hooks & Utils
import { useFilesFilters } from "../hooks/useFilesFilters";
import { useUploadManager } from "../hooks/useUploadManager";
import { useFileDownload } from "../hooks/useFileDownload";
import { useFileDelete } from "../hooks/useFileDelete";
import { applyFilters } from "../utils/file-filtering";
import { sortFiles } from "../utils/file-sorting";
import { inferFileKind } from "../utils/file-helpers";
import type { RouterOutputs } from "@/lib/trpc/client";
// Types
import type { ProjectFile } from "../types";

type FilesPageClientProps = {
  projectId: string;
  initialFiles?: RouterOutputs["file"]["list"];
  embedded?: boolean;
  canManage?: boolean;
  onFilesChanged?: () => void;
};

export function FilesPageClient({
  projectId,
  initialFiles,
  embedded = false,
  canManage = true,
  onFilesChanged,
}: FilesPageClientProps) {
  const {
    query,
    sortBy,
    viewMode,
    typeFilter,
    statusFilter,
    setQuery,
    setSortBy,
    setViewMode,
    setTypeFilter,
    setStatusFilter,
  } = useFilesFilters();

  const [folderId, setFolderId] = useState<string | null>(null);
  const [folderName, setFolderName] = useState("");
  const [creatingFolder, setCreatingFolder] = useState(false);
  const folders = trpc.files.getFolders.useQuery({
    projectId,
    includeNested: true,
  });
  const createFolder = trpc.files.createFolder.useMutation({
    onSuccess: async (folder) => {
      if (!folder) return;
      await folders.refetch();
      setFolderId(folder.id);
      setFolderName("");
      setCreatingFolder(false);
      toast.success("Folder created.");
    },
    onError: () => toast.error("Could not create the folder. Try again."),
  });
  const list = trpc.file.list.useInfiniteQuery(
    { projectId, folderId },
    {
      getNextPageParam: (page) => page.nextCursor,
      refetchOnMount: "always",
      refetchOnWindowFocus: "always",
      initialData:
        folderId === null && initialFiles
          ? { pages: [initialFiles], pageParams: [undefined] }
          : undefined,
    },
  );
  const rawFiles = useMemo(
    () => list.data?.pages.flatMap(({ items }) => items) ?? [],
    [list.data],
  );

  // Map raw rows to ProjectFile shape
  const allFiles: ProjectFile[] = useMemo(() => {
    return rawFiles.map((row) => {
      const latestVersion =
        row.versions.find(({ id }) => id === row.currentVersionId) ??
        row.versions[0];
      return {
        id: row.id,
        name: row.name,
        mimeType: row.type ?? "",
        fileKind: inferFileKind(row.type ?? ""),
        approvalStatus: row.approvalStatus,
        versionNumber: latestVersion?.versionNumber ?? 1,
        sizeBytes: latestVersion?.size ?? 0,
        updatedAt: new Date(row.updatedAt), // Parsed to Date here once
        storagePath: latestVersion?.storagePath ?? "",
      };
    });
  }, [rawFiles]);

  // ── Derived state ──────────────────────────────────────────────────────────

  const filteredFiles = useMemo(
    () =>
      sortFiles(
        applyFilters(allFiles, query, typeFilter, statusFilter),
        sortBy,
      ),
    [allFiles, query, typeFilter, statusFilter, sortBy],
  );

  const recentFiles = useMemo(
    () =>
      [...allFiles]
        .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()) // 2. Removed redundant Date parsing
        .slice(0, 5),
    [allFiles],
  );

  // ── Upload ─────────────────────────────────────────────────────────────────

  const { queue, addFiles, retry, remove } = useUploadManager({
    projectId,
    onSuccess: onFilesChanged,
  });
  const replacementInput = useRef<HTMLInputElement>(null);
  const replacementTarget = useRef<{
    existingAssetId: string;
    folderId: string | null;
  }>(null);
  const handleReplace = (assetId: string) => {
    replacementTarget.current = { existingAssetId: assetId, folderId };
    replacementInput.current?.click();
  };

  // ── Download ───────────────────────────────────────────────────────────────

  const { downloadFile } = useFileDownload();

  const handleDownload = useCallback(
    (storagePath: string, fileName: string) => {
      void downloadFile(storagePath, fileName);
    },
    [downloadFile],
  );

  // ── Delete ─────────────────────────────────────────────────────────────────

  const [pendingDelete, setPendingDelete] = useState<{
    id: string;
    name: string;
  } | null>(null);

  const { deleteFile, isDeleting } = useFileDelete({
    projectId,
    onSuccess: () => {
      setPendingDelete(null);
      onFilesChanged?.();
    },
  });

  const handleDeleteRequest = useCallback(
    (assetId: string, fileName: string) => {
      setPendingDelete({ id: assetId, name: fileName });
    },
    [],
  );

  const handleDeleteConfirm = useCallback(async () => {
    if (!pendingDelete) return;
    await deleteFile(pendingDelete.id);
  }, [deleteFile, pendingDelete]);

  // ── Scrolling ──────────────────────────────────────────────────────────────
  // Note: While refs are technically "React-pure", using IDs here is an acceptable
  // tradeoff to avoid prop-drilling refs deep into the FilesContent component.

  const scrollToDropzone = useCallback(() => {
    document.getElementById("upload-dropzone")?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }, []);

  const scrollToViewAll = useCallback(() => {
    document.getElementById("view-all")?.scrollIntoView({
      behavior: "smooth",
      block: "start",
      inline: "nearest",
    });
  }, []);

  const controls = (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-sm">
          Folder
          <select
            className="bg-background h-9 rounded-md border px-2 text-sm"
            value={folderId ?? ""}
            onChange={(event) => setFolderId(event.target.value || null)}
          >
            <option value="">Project root</option>
            {folders.data?.map((folder) => {
              const names = [folder.name];
              const seen = new Set([folder.id]);
              let parent = folders.data.find(
                ({ id }) => id === folder.parentId,
              );
              while (parent && !seen.has(parent.id)) {
                seen.add(parent.id);
                names.unshift(parent.name);
                const { parentId } = parent;
                parent = folders.data.find(({ id }) => id === parentId);
              }
              return (
                <option key={folder.id} value={folder.id}>
                  {names.join(" / ")}
                </option>
              );
            })}
          </select>
        </label>
        {canManage && (
          <Button
            variant="outline"
            onClick={() => setCreatingFolder(!creatingFolder)}
          >
            New folder
          </Button>
        )}
      </div>
      {folders.isError && (
        <div role="alert" className="flex items-center gap-2 text-sm">
          Could not load folders.{" "}
          <Button
            variant="outline"
            size="sm"
            onClick={() => void folders.refetch()}
          >
            Retry
          </Button>
        </div>
      )}
      {creatingFolder && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (folderName.trim())
              createFolder.mutate({
                projectId,
                parentId: folderId,
                name: folderName.trim(),
              });
          }}
        >
          <Input
            aria-label="Folder name"
            value={folderName}
            maxLength={100}
            onChange={(event) => setFolderName(event.target.value)}
            className="w-48"
          />
          <Button
            type="submit"
            disabled={createFolder.isPending || !folderName.trim()}
          >
            Create folder
          </Button>
        </form>
      )}
    </div>
  );

  return (
    <div className="flex h-full w-full min-w-0">
      {!embedded && (
        <FilesSidebar
          selectedType={typeFilter}
          onTypeChange={setTypeFilter}
          selectedStatus={statusFilter}
          onStatusChange={setStatusFilter}
          files={allFiles}
          onUploadClick={scrollToDropzone}
        />
      )}

      <FilesContent
        projectId={projectId}
        files={filteredFiles}
        recentFiles={recentFiles}
        query={query}
        onQueryChange={setQuery}
        sortBy={sortBy}
        onSortChange={setSortBy}
        viewMode={viewMode}
        onViewChange={setViewMode}
        typeFilter={typeFilter}
        totalCount={allFiles.length}
        uploadQueue={queue}
        onFilesAdded={
          canManage ? (files) => addFiles(files, { folderId }) : undefined
        }
        onRetry={retry}
        onRemove={remove}
        onDownload={handleDownload}
        onReplace={canManage ? handleReplace : undefined}
        onDelete={canManage ? handleDeleteRequest : undefined}
        onUploadClick={canManage ? scrollToDropzone : undefined}
        onViewAll={scrollToViewAll}
        controls={controls}
        loading={list.isPending}
        onRetryList={
          list.isError && !list.data ? () => void list.refetch() : undefined
        }
        onLoadMore={
          list.hasNextPage ? () => void list.fetchNextPage() : undefined
        }
        isLoadingMore={list.isFetchingNextPage}
        loadMoreFailed={list.isFetchNextPageError}
      />

      {canManage && (
        <input
          ref={replacementInput}
          type="file"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            const target = replacementTarget.current;
            if (file && target) {
              addFiles([file], target);
              scrollToDropzone();
            }
            event.target.value = "";
          }}
        />
      )}

      <DeleteFileDialog
        fileName={pendingDelete?.name ?? ""}
        open={!!pendingDelete}
        onOpenChange={(open) => {
          if (!open && !isDeleting) setPendingDelete(null);
        }}
        onConfirm={handleDeleteConfirm}
        isDeleting={isDeleting}
      />
    </div>
  );
}
