"use client";

import { useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { type FileRejection, useDropzone } from "react-dropzone";
import { Loader2, UploadCloud } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PLAN_LIMITS, type PlanTier } from "@/config/plans";
import { uploadClientFile, type ClientUpload } from "../lib/client-upload";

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
  const [failed, setFailed] = useState<ClientUpload[]>([]);
  const [rejections, setRejections] = useState<FileRejection[]>([]);
  const busy = useRef(false);
  const maxSize = PLAN_LIMITS[orgPlan].maxUploadSizeBytes;

  const runUploads = useCallback(
    async (entries: ClientUpload[]) => {
      if (busy.current || entries.length === 0) return;
      busy.current = true;
      setUploading(true);
      let uploaded = false;
      try {
        for (const entry of entries) {
          const result = await uploadClientFile({ projectId, folderId }, entry);
          setFailed((previous) => {
            const remaining = previous.filter(({ id }) => id !== entry.id);
            return result ? [...remaining, result] : remaining;
          });
          if (!result) {
            uploaded = true;
            toast.success(`${entry.file.name} uploaded`);
          }
        }
      } finally {
        if (uploaded) router.refresh();
        busy.current = false;
        setUploading(false);
      }
    },
    [folderId, projectId, router],
  );

  const onDrop = useCallback(
    (files: File[], rejected: FileRejection[]) => {
      setRejections(rejected);
      void runUploads(files.map((file) => ({ id: crypto.randomUUID(), file })));
    },
    [runUploads],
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
      {(failed.length > 0 || rejections.length > 0) && (
        <ul aria-label="Upload issues" className="space-y-2" aria-live="polite">
          {rejections.map(({ file, errors }, index) => (
            <li
              key={`${file.name}:${index}`}
              className="text-danger text-sm wrap-anywhere"
            >
              <span className="font-medium">{file.name}</span>
              <p>
                {errors
                  .map((error) =>
                    error.code === "file-too-large"
                      ? `Exceeds the ${Math.round(maxSize / (1024 * 1024))} MB limit.`
                      : error.message,
                  )
                  .join(" ")}
              </p>
            </li>
          ))}
          {failed.map((entry) => (
            <li
              key={entry.id}
              className="flex flex-wrap items-center justify-between gap-2 text-sm"
            >
              <div className="text-danger min-w-0 wrap-anywhere">
                <p className="font-medium">{entry.file.name}</p>
                <p>{entry.error}</p>
              </div>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={uploading}
                  onClick={() => void runUploads([entry])}
                >
                  Retry {entry.stored ? "save" : "upload"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={uploading}
                  onClick={() =>
                    setFailed((previous) =>
                      previous.filter(({ id }) => id !== entry.id),
                    )
                  }
                >
                  Dismiss
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
