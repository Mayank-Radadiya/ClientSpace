import { useState, type ReactNode } from "react";
import { Page } from "react-pdf";
import { Loader2 } from "lucide-react";

export function ProofPdfPage({
  number,
  width,
  visible,
  onError,
  children,
}: {
  number: number;
  width: number;
  visible: boolean;
  onError: () => void;
  children: ReactNode;
}) {
  const [aspectRatio, setAspectRatio] = useState(1 / Math.SQRT2);
  const [renderedWidth, setRenderedWidth] = useState<number | null>(null);

  return (
    <div
      data-proof-page={number}
      id={`pdf-page-${number}`}
      className="bg-background relative mx-auto shrink-0 rounded-lg shadow-(--shadow-panel)"
      style={{ width, aspectRatio }}
    >
      {visible && (
        <>
          <Page
            pageNumber={number}
            width={width}
            loading={
              <div
                role="status"
                className="text-muted-foreground flex items-center justify-center gap-2 p-6 text-sm"
              >
                <Loader2
                  className="size-4 motion-safe:animate-spin"
                  aria-hidden="true"
                />{" "}
                Loading page {number}…
              </div>
            }
            onLoadSuccess={(page) => {
              const viewport = page.getViewport({ scale: 1 });
              setAspectRatio(viewport.width / viewport.height);
            }}
            onRenderSuccess={() => setRenderedWidth(width)}
            onLoadError={onError}
            onRenderError={onError}
          />
          {renderedWidth === width && children}
        </>
      )}
    </div>
  );
}
