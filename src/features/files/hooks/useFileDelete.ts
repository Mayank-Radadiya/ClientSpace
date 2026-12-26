"use client";

import { useCallback } from "react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc/client";

type UseFileDeleteOptions = {
  projectId: string;
  onSuccess?: () => void;
};

export function useFileDelete({ projectId, onSuccess }: UseFileDeleteOptions) {
  const utils = trpc.useUtils();
  const { mutateAsync: deleteAsset, isPending: isDeleting } =
    trpc.file.deleteAsset.useMutation();

  const deleteFile = useCallback(
    async (assetId: string) => {
      try {
        await deleteAsset({ assetId, projectId });
        await Promise.all([
          utils.file.getAssets.invalidate({ projectId }),
          utils.file.list.invalidate({ projectId }),
          utils.files.list.invalidate({ projectId }),
          utils.dashboard.getMetrics.invalidate(),
        ]);
        toast.success("File deleted.");
        onSuccess?.();
      } catch {
        toast.error("Could not delete the file. Try again.");
      }
    },
    [deleteAsset, onSuccess, projectId, utils],
  );

  return { deleteFile, isDeleting };
}
