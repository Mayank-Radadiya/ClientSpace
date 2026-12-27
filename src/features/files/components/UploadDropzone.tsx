"use client";

import { useCallback, useState } from "react";
import { useDropzone } from "react-dropzone";
import { UploadCloud, File, X, CheckCircle2, AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";

export type UploadQueueItem = {
  id: string;
  file: File;
  status: "pending" | "uploading" | "success" | "error";
  progress: number;
  error?: string;
};

type UploadDropzoneProps = {
  queue: UploadQueueItem[];
  onFilesAdded: (files: File[]) => void;
  onRetry: (id: string) => void;
  onRemove: (id: string) => void;
};

export function UploadDropzone({
  queue,
  onFilesAdded,
  onRetry,
  onRemove,
}: UploadDropzoneProps) {
  const [isDragActive, setIsDragActive] = useState(false);

  const onDrop = useCallback(
    (acceptedFiles: File[]) => {
      onFilesAdded(acceptedFiles);
      setIsDragActive(false);
    },
    [onFilesAdded],
  );

  const { getRootProps, getInputProps, isDragReject } = useDropzone({
    onDrop,
    onDragEnter: () => setIsDragActive(true),
    onDragLeave: () => setIsDragActive(false),
  });

  return (
    <div className="space-y-4">
      <div
        {...getRootProps({
          role: "button",
          "aria-label": "Choose files to upload",
        })}
        className={cn(
          "relative flex min-h-40 cursor-pointer flex-col items-center justify-center rounded-(--radius-panel) border border-dashed border-(--control) p-5 text-center duration-(--duration-fast) ease-(--ease-out-quart) motion-safe:transition-[background-color,border-color]",
          isDragReject
            ? "border-destructive bg-(--danger-soft)"
            : isDragActive
              ? "border-(--accent-blue) bg-(--accent-blue-soft)"
              : "hover:bg-muted hover:border-(--accent-blue)",
        )}
      >
        <input {...getInputProps()} />

        <div className="mb-3 flex size-10 items-center justify-center rounded-lg bg-(--accent-blue-soft)">
          <UploadCloud className="size-5 text-(--link)" />
        </div>

        <p className="mb-1 text-sm font-semibold">
          {isDragActive
            ? "Drop files here"
            : isDragReject
              ? "Invalid file type"
              : "Drag and drop files here"}
        </p>
        <p className="text-muted-foreground text-sm">
          or{" "}
          <span className="text-primary font-medium underline-offset-2 hover:underline">
            browse
          </span>{" "}
          to choose files
        </p>
        <p className="text-muted-foreground mt-3 text-xs">
          PDFs, images, documents, spreadsheets, and presentations
        </p>
      </div>

      {queue.length > 0 && (
        <div className="rounded-xl border">
          <div className="border-b px-4 py-2">
            <p className="text-muted-foreground text-xs font-medium tabular-nums">
              Uploading {queue.length} file{queue.length !== 1 ? "s" : ""}
            </p>
          </div>

          <div className="max-h-[300px] divide-y overflow-y-auto">
            {queue.map((item) => (
              <div key={item.id} className="flex items-center gap-3 px-4 py-3">
                <div className="bg-muted flex h-8 w-8 shrink-0 items-center justify-center rounded-md">
                  <File className="text-muted-foreground h-4 w-4" />
                </div>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {item.file.name}
                  </p>
                  <div className="mt-1 flex items-center gap-2">
                    {item.status === "uploading" && (
                      <Progress value={item.progress} className="h-1.5 w-20" />
                    )}
                    <span className="text-muted-foreground text-xs">
                      {item.status === "pending" && "Waiting..."}
                      {item.status === "uploading" && `${item.progress}%`}
                      {item.status === "success" && (
                        <span className="text-success">Complete</span>
                      )}
                      {item.status === "error" && (
                        <span className="text-destructive">{item.error}</span>
                      )}
                    </span>
                  </div>
                </div>

                {item.status === "success" && (
                  <CheckCircle2 className="text-success h-5 w-5" />
                )}
                {item.status === "error" && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-8 pointer-coarse:size-11"
                    onClick={() => onRetry(item.id)}
                  >
                    <AlertCircle className="h-4 w-4" />
                  </Button>
                )}
                {item.status !== "uploading" && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-8 shrink-0 pointer-coarse:size-11"
                    onClick={() => onRemove(item.id)}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
