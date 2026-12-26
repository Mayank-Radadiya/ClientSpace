"use client";

import { useCallback } from "react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc/client";

export function useFileDownload() {
  const { mutateAsync: getSignedUrl, isPending: isDownloading } =
    trpc.file.getSignedDownloadUrl.useMutation();

  const downloadFile = useCallback(
    async (storagePath: string, fileName?: string) => {
      try {
        const { url } = await getSignedUrl({ storagePath, fileName });
        const link = document.createElement("a");
        link.href = url;
        link.download = fileName ?? "download";
        document.body.appendChild(link);
        link.click();
        link.remove();
      } catch {
        toast.error("Could not download the file. Try again.");
      }
    },
    [getSignedUrl],
  );

  return { downloadFile, isDownloading };
}
