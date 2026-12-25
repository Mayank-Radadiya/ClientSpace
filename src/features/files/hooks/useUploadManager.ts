"use client";

import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc/client";
import { getUploadToken, createFileVersion } from "../server/actions";

export type UploadTarget = {
  folderId: string | null;
  existingAssetId?: string;
};

export type UploadQueueItem = {
  id: string;
  file: File;
  target: UploadTarget;
  status: "pending" | "uploading" | "success" | "error";
  progress: number;
  error?: string;
};

type UploadRecord = {
  storagePath: string;
  fileName: string;
  folderId: string | null;
};

export function useUploadManager({
  projectId,
  onSuccess,
}: {
  projectId: string;
  onSuccess?: () => void;
}) {
  const [queue, setQueue] = useState<UploadQueueItem[]>([]);
  const uploaded = useRef(new Map<string, UploadRecord>());
  const active = useRef(new Set<string>());
  const utils = trpc.useUtils();

  const update = useCallback((id: string, patch: Partial<UploadQueueItem>) => {
    setQueue((items) =>
      items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  }, []);

  const uploadSingle = useCallback(
    async ({ id, file, target }: UploadQueueItem) => {
      if (active.current.has(id)) return;
      active.current.add(id);
      update(id, { status: "uploading", progress: 10, error: undefined });
      try {
        const metadata = {
          projectId,
          fileSize: file.size,
          fileType: file.type,
        };
        let record = uploaded.current.get(id);
        if (!record) {
          const result = await getUploadToken({
            ...metadata,
            ...target,
            fileName: file.name,
          });
          const { signedUrl, storagePath, pendingAssetName, folderId } =
            result.data ?? {};
          if (
            typeof signedUrl !== "string" ||
            typeof storagePath !== "string" ||
            typeof pendingAssetName !== "string" ||
            (folderId !== null && typeof folderId !== "string")
          ) {
            throw new Error(result.error ?? "Could not authorize the upload.");
          }
          update(id, { progress: 35 });
          const response = await fetch(signedUrl, {
            method: "PUT",
            headers: { "Content-Type": file.type },
            body: file,
          });
          if (!response.ok)
            throw new Error("Could not upload the file to storage.");
          record = { storagePath, fileName: pendingAssetName, folderId };
          // A metadata retry reuses the same object key and the server's idempotency check.
          uploaded.current.set(id, record);
        }
        update(id, { progress: 70 });
        const result = await createFileVersion({
          ...metadata,
          ...record,
          existingAssetId: target.existingAssetId,
        });
        if (!result.success)
          throw new Error(result.error ?? "Could not save the upload.");
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : "Could not upload this file.";
        update(id, { status: "error", error: message });
        toast.error(message);
        return;
      } finally {
        active.current.delete(id);
      }

      uploaded.current.delete(id);
      update(id, { status: "success", progress: 100 });
      toast.success(`${file.name} uploaded`);
      void Promise.all([
        utils.file.getAssets.invalidate({ projectId }),
        utils.file.list.invalidate({ projectId }),
        utils.files.list.invalidate({ projectId }),
        ...(target.existingAssetId
          ? [
              utils.file.getVersionHistory.invalidate({
                assetId: target.existingAssetId,
              }),
            ]
          : []),
      ]);
      onSuccess?.();
    },
    [onSuccess, projectId, update, utils],
  );

  const addFiles = useCallback(
    (files: File[], target: UploadTarget = { folderId: null }) => {
      if (target.existingAssetId && files.length !== 1) {
        toast.error("Choose one file for the new version.");
        return;
      }
      const items = files.map(
        (file): UploadQueueItem => ({
          id: crypto.randomUUID(),
          file,
          target,
          status: "pending",
          progress: 0,
        }),
      );
      setQueue((prev) => [...prev, ...items]);
      items.forEach((item) => void uploadSingle(item));
    },
    [uploadSingle],
  );

  const retry = useCallback(
    (id: string) => {
      const item = queue.find((candidate) => candidate.id === id);
      if (item?.status === "error") void uploadSingle(item);
    },
    [queue, uploadSingle],
  );

  const remove = useCallback((id: string) => {
    if (active.current.has(id)) return;
    uploaded.current.delete(id);
    setQueue((items) => items.filter((item) => item.id !== id));
  }, []);

  const hasActive = queue.some(
    (item) => item.status === "pending" || item.status === "uploading",
  );
  return { queue, addFiles, retry, remove, hasActive };
}
