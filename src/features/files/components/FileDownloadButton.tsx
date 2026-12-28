"use client";

import { Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { trpc } from "@/trpc/client";

export function FileDownloadButton({
  storagePath,
  fileName,
}: {
  storagePath: string;
  fileName: string;
}) {
  const download = trpc.file.getSignedDownloadUrl.useMutation({
    onSuccess({ url }) {
      window.location.assign(url);
    },
    onError() {
      toast.error("Could not download the file. Please try again.");
    },
  });

  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      disabled={download.isPending}
      onClick={() => download.mutate({ storagePath, fileName })}
      className="pointer-coarse:min-h-11"
    >
      <Download aria-hidden="true" />
      {download.isPending ? "Preparing download…" : "Download"}
    </Button>
  );
}
