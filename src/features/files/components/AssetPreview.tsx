"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { FileText, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getFilePreviewType } from "../preview-type";
import { FileDownloadButton } from "./FileDownloadButton";

const AssetPdfPreview = dynamic(
  () => import("./AssetPdfPreview").then((module) => module.AssetPdfPreview),
  { ssr: false },
);

export function AssetPreview({
  assetName,
  mimeType,
  url,
  storagePath,
}: {
  assetName: string;
  mimeType: string;
  url: string | null;
  storagePath: string | null;
}) {
  const router = useRouter();
  const type = getFilePreviewType(mimeType);
  const [state, setState] = useState<"loading" | "loaded" | "error">("loading");

  function retry() {
    setState("loading");
    router.refresh();
  }

  const showPreview = Boolean(type && url && state !== "error");
  return (
    <section
      aria-label="File preview"
      className="bg-muted text-muted-foreground flex min-h-52 min-w-0 flex-col items-center justify-center gap-3 rounded-(--radius-panel) border p-4 text-center text-sm"
    >
      {showPreview ? (
        <>
          {state === "loading" && (
            <p role="status" className="flex items-center gap-2">
              <Loader2
                className="size-4 motion-safe:animate-spin"
                aria-hidden="true"
              />
              Loading preview…
            </p>
          )}
          {type === "pdf" ? (
            <AssetPdfPreview
              url={url!}
              assetName={assetName}
              onLoaded={() => setState("loaded")}
              onError={() => setState("error")}
            />
          ) : (
            /* eslint-disable-next-line @next/next/no-img-element -- The private URL must be fetched directly. */
            <img
              src={url!}
              alt={assetName}
              className="max-h-[65vh] w-full object-contain"
              onLoad={() => setState("loaded")}
              onError={() => setState("error")}
            />
          )}
        </>
      ) : (
        <>
          <FileText aria-hidden className="size-6" />
          <p>
            {type
              ? "Preview unavailable"
              : "Preview unavailable for this file type"}
          </p>
        </>
      )}
      <div className="flex flex-wrap justify-center gap-2">
        {type && storagePath && !showPreview && (
          <Button type="button" size="sm" variant="outline" onClick={retry}>
            Retry preview
          </Button>
        )}
        {storagePath && (
          <FileDownloadButton storagePath={storagePath} fileName={assetName} />
        )}
      </div>
    </section>
  );
}
