"use client";

import { useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useDropzone } from "react-dropzone";
import { Loader2, UploadCloud } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PLAN_LIMITS, type PlanTier } from "@/config/plans";
import {
  getUploadToken,
  createFileVersion,
} from "@/features/files/server/actions";

interface ClientFileUploaderProps {
  projectId: string;
  folderId: string;
  orgPlan: PlanTier;
}

export function ClientFileUploader({
  projectId,
  folderId,
  orgPlan,
}: ClientFileUploaderProps) {
  const router = useRouter();
  const [uploading, setUploading] = useState(false);
  const maxSize = useMemo(
    () => PLAN_LIMITS[orgPlan].maxUploadSizeBytes,
    [orgPlan],
  );

  const onDrop = useCallback(
    async (acceptedFiles: File[]) => {
      if (acceptedFiles.length === 0) return;

      setUploading(true);
      let uploaded = false;
      try {
        for (const file of acceptedFiles) {
          const tokenResult = await getUploadToken({
            projectId,
            folderId,
            existingAssetId: null,
            fileName: file.name,
            fileType: file.type,
            fileSize: file.size,
          });

          if (tokenResult.error || !tokenResult.data) {
            toast.error(tokenResult.error ?? `Failed to upload ${file.name}`);
            continue;
          }

          const { signedUrl, storagePath, pendingAssetName } =
            tokenResult.data as {
              signedUrl: string;
              storagePath: string;
              pendingAssetName: string;
            };

          const putRes = await fetch(signedUrl, {
            method: "PUT",
            headers: { "Content-Type": file.type },
            body: file,
          });

          if (!putRes.ok) {
            toast.error(`Failed upload: ${file.name}`);
            continue;
          }

          const recordResult = await createFileVersion({
            projectId,
            storagePath,
            fileSize: file.size,
            fileType: file.type,
            fileName: pendingAssetName,
            folderId,
            existingAssetId: null,
          });

          if (!recordResult.success) {
            toast.error(recordResult.error ?? `Failed to record ${file.name}`);
            continue;
          }

          uploaded = true;
          toast.success(`${file.name} uploaded`);
        }
      } catch {
        toast.error("Couldn’t finish uploading. Try again.");
      } finally {
        if (uploaded) router.refresh();
        setUploading(false);
      }
    },
    [projectId, folderId, router],
  );

  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({
    onDrop,
    maxSize,
    disabled: uploading,
  });

  return (
    <section className="bg-card border-border space-y-4 rounded-xl border p-5 shadow-(--shadow-panel)">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-foreground text-sm font-semibold">
            Upload files
          </h3>
          <p className="text-muted-foreground text-xs">
            Saved to the Client Uploads folder
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={uploading}
          onClick={open}
          className="pointer-coarse:min-h-11"
        >
          {uploading && (
            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          )}
          {uploading ? "Uploading…" : "Browse files"}
        </Button>
      </div>

      <div
        {...getRootProps()}
        className={cn(
          "transition-control cursor-pointer rounded-xl border border-dashed p-6 text-center",
          isDragActive
            ? "portal-accent-border bg-muted/60"
            : "border-border-strong bg-muted/20 hover:bg-muted/40",
          uploading && "pointer-events-none opacity-60",
        )}
      >
        <input {...getInputProps()} />
        <UploadCloud
          className="text-muted-foreground mx-auto mb-2 size-5"
          aria-hidden="true"
        />
        <p className="text-foreground text-sm font-medium">
          {isDragActive
            ? "Drop files to upload"
            : "Drag files here or click to browse"}
        </p>
        <p className="text-muted-foreground mt-1 text-xs tabular-nums">
          Max file size: {Math.round(maxSize / (1024 * 1024))} MB
        </p>
      </div>
    </section>
  );
}
