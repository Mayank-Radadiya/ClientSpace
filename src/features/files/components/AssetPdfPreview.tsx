"use client";

import { useEffect, useRef, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url,
).toString();

export function AssetPdfPreview({
  url,
  assetName,
  onLoaded,
  onError,
}: {
  url: string;
  assetName: string;
  onLoaded: () => void;
  onError: () => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);
  useEffect(() => {
    const node = container.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.floor(entry.contentRect.width));
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={container}
      role="group"
      aria-label={assetName}
      className="w-full min-w-0 space-y-2"
    >
      {count > 1 && (
        <div className="flex items-center justify-center gap-2">
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            aria-label="Previous page"
            disabled={page === 1}
            onClick={() => setPage((current) => current - 1)}
          >
            <ChevronLeft aria-hidden="true" />
          </Button>
          <span aria-live="polite" className="text-sm tabular-nums">
            Page {page} of {count}
          </span>
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            aria-label="Next page"
            disabled={page === count}
            onClick={() => setPage((current) => current + 1)}
          >
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
      )}
      <Document
        file={url}
        loading={null}
        onSourceError={onError}
        onLoadError={onError}
        onLoadSuccess={({ numPages }) => setCount(numPages)}
      >
        {count > 0 && width > 0 && (
          <Page
            pageNumber={page}
            width={width}
            loading={
              <p role="status" className="py-4 text-sm">
                Loading page {page}…
              </p>
            }
            onLoadError={onError}
            onRenderError={onError}
            onRenderSuccess={onLoaded}
          />
        )}
      </Document>
    </div>
  );
}
