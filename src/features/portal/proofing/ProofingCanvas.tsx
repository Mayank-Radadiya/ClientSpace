"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Document, pdfjs } from "react-pdf";
import { AnimatePresence, motion } from "motion/react";
import {
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Loader2,
  Info,
} from "lucide-react";
import { trpc } from "@/trpc/client";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  InlinePopover,
  ThreadSidePanel,
  AnnotationsSidebar,
} from "./AnnotationPopover";
import type { Annotation } from "./types";
import { useProofingAnnotations } from "./useProofingAnnotations";
import { useProofViewport } from "./useProofViewport";
import { ProofPdfPage } from "./ProofPdfPage";
import { ProofPinTarget, type PinPosition } from "./ProofPinTarget";

// Standard react-pdf styles for annotations & text layer selection
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";

// Configure local worker
pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url,
).toString();

interface ProofingCanvasProps {
  assetUrl: string;
  assetType: "image" | "pdf";
  assetId: string;
  orgId: string;
  initialAnnotations: Annotation[];
  canAddAnnotations: boolean;
  currentUserId: string;
  currentUserName: string;
  currentUserAvatar?: string;
  currentUserRole: string;
  onRetryPreview?: () => void;
  downloadAction?: ReactNode;
}

export function ProofingCanvas({
  assetUrl,
  assetType,
  assetId,
  orgId,
  initialAnnotations,
  canAddAnnotations,
  currentUserId,
  currentUserRole,
  onRetryPreview,
  downloadAction,
}: ProofingCanvasProps) {
  const { annotations, applyConfirmedChange } = useProofingAnnotations(
    assetId,
    orgId,
    initialAnnotations,
  );
  const [numPages, setNumPages] = useState<number | null>(null);
  const onDocumentLoadSuccess = ({ numPages }: { numPages: number }) => {
    setNumPages(numPages);
  };
  const [activePage, setActivePage] = useState<number>(1);
  const [pendingPin, setPendingPin] = useState<PinPosition | null>(null);
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [showPulsingHint, setShowPulsingHint] = useState(
    initialAnnotations.length === 0,
  );
  const [isSaving, setIsSaving] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [previewFailed, setPreviewFailed] = useState(false);

  const { containerRef, width, visiblePages } = useProofViewport(numPages ?? 0);
  const createAnnotationMutation = trpc.comments.createAnnotation.useMutation();
  const createReplyMutation = trpc.comments.createReply.useMutation();
  const resolveAnnotationMutation =
    trpc.comments.resolveAnnotation.useMutation();

  const isAgency = currentUserRole !== "client";

  // Hide pulsing hint after 6 seconds
  useEffect(() => {
    if (showPulsingHint) {
      const t = setTimeout(() => setShowPulsingHint(false), 6000);
      return () => clearTimeout(t);
    }
  }, [showPulsingHint]);

  function placePin(position: PinPosition) {
    setPendingPin(position);
    setSelectedPinId(null);
    setShowPulsingHint(false);
  }

  // Save new annotation pin
  const handleAddAnnotation = async (body: string) => {
    if (!pendingPin) return;
    setIsSaving(true);
    try {
      const comment = await createAnnotationMutation.mutateAsync({
        assetId,
        body,
        x: pendingPin.x,
        y: pendingPin.y,
        page: pendingPin.page,
      });
      applyConfirmedChange((prev) =>
        [...prev.filter((item) => item.id !== comment.id), comment].sort(
          (a, b) => (a.metadata?.pinNumber ?? 0) - (b.metadata?.pinNumber ?? 0),
        ),
      );
      setPendingPin(null);
      setSelectedPinId(comment.id); // Open comments thread
      toast.success("Feedback pin placed!");
    } catch (err) {
      toast.error(
        err instanceof Error && err.message
          ? err.message
          : "Failed to drop pin.",
      );
    } finally {
      setIsSaving(false);
    }
  };

  // Save reply to existing thread
  const handleAddReply = async (body: string) => {
    if (!selectedPinId) return;
    const reply = await createReplyMutation.mutateAsync({
      parentId: selectedPinId,
      body,
    });
    applyConfirmedChange((prev) =>
      prev.map((a) => {
        if (a.id === selectedPinId) {
          return {
            ...a,
            replies: [
              ...a.replies.filter((item) => item.id !== reply.id),
              reply,
            ],
          };
        }
        return a;
      }),
    );
  };

  // Resolve existing thread
  const handleResolveAnnotation = async () => {
    if (!selectedPinId) return;
    try {
      await resolveAnnotationMutation.mutateAsync({ commentId: selectedPinId });
      applyConfirmedChange((prev) =>
        prev.map((a) =>
          a.id === selectedPinId ? { ...a, resolved: true } : a,
        ),
      );
      setSelectedPinId(null);
      toast.success("Feedback pin resolved!");
    } catch (err) {
      toast.error(
        err instanceof Error && err.message
          ? err.message
          : "Failed to resolve pin.",
      );
    }
  };

  // Select Sidebar Item / Scroll & Anchor
  const handleSelectSidebarPin = (id: string, pageNum: number | null) => {
    setSelectedPinId(id);
    setPendingPin(null);
    if (pageNum) {
      setActivePage(pageNum);
      const el = document.getElementById(`pdf-page-${pageNum}`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  };

  const selectedAnnotation =
    annotations.find((a) => a.id === selectedPinId) || null;

  function renderPins(page: number | null) {
    return (
      <>
        {canAddAnnotations && <ProofPinTarget page={page} onPlace={placePin} />}
        {annotations
          .filter(
            (annotation) =>
              !annotation.resolved && annotation.metadata?.page === page,
          )
          .map((annotation) => (
            <AnnotationPin
              key={annotation.id}
              annotation={annotation}
              onSelect={() => handleSelectSidebarPin(annotation.id, page)}
              active={selectedPinId === annotation.id}
            />
          ))}
        {pendingPin && pendingPin.page === page && (
          <>
            <PendingPin x={pendingPin.x} y={pendingPin.y} />
            <InlinePopover
              x={pendingPin.x}
              y={pendingPin.y}
              onSave={handleAddAnnotation}
              onCancel={() => setPendingPin(null)}
              isSaving={isSaving}
            />
          </>
        )}
      </>
    );
  }

  return (
    <div className="bg-card border-border flex h-full min-h-0 w-full flex-col overflow-hidden md:flex-row">
      {!expanded && (
        <AnnotationsSidebar
          annotations={annotations.filter((a) => !a.resolved)}
          resolvedAnnotations={annotations.filter((a) => a.resolved)}
          onSelectPin={handleSelectSidebarPin}
          openCount={annotations.filter((a) => !a.resolved).length}
        />
      )}

      {/* 2. Interactive Main Proofing Frame */}
      <div className="bg-muted/30 relative flex min-h-0 min-w-0 flex-1 flex-col">
        {/* Top Control Bar */}
        <div className="border-border bg-card flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5">
          <div className="flex items-center gap-2">
            <span className="text-foreground text-sm font-semibold tracking-tight">
              Review Canvas
            </span>
          </div>

          <div className="flex items-center gap-2">
            {/* PDF Multi-page Jump Controls */}
            {assetType === "pdf" && numPages && numPages > 1 && (
              <div className="bg-muted/60 flex items-center gap-1 rounded-lg p-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Previous page"
                  disabled={activePage === 1}
                  onClick={() => {
                    const next = Math.max(1, activePage - 1);
                    setActivePage(next);
                    document
                      .getElementById(`pdf-page-${next}`)
                      ?.scrollIntoView({ behavior: "smooth" });
                  }}
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                </Button>
                <span className="text-foreground px-2 text-xs font-medium tabular-nums">
                  Page {activePage} of {numPages}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Next page"
                  disabled={activePage === numPages}
                  onClick={() => {
                    const next = Math.min(numPages, activePage + 1);
                    setActivePage(next);
                    document
                      .getElementById(`pdf-page-${next}`)
                      ?.scrollIntoView({ behavior: "smooth" });
                  }}
                >
                  <ChevronRight className="size-4" aria-hidden="true" />
                </Button>
              </div>
            )}

            {assetType === "pdf" && !previewFailed && numPages !== null && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setZoom(zoom === 1 ? 1.5 : 1)}
              >
                {zoom === 1 ? "Zoom in" : "Fit width"}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="icon-xs"
              aria-label={expanded ? "Show feedback sidebar" : "Expand canvas"}
              onClick={() => setExpanded(!expanded)}
              className="hover:bg-muted"
            >
              <Maximize2 className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </div>

        {/* Scrollable Workspace */}
        <div
          ref={containerRef}
          data-proof-viewport
          className="relative flex min-h-0 flex-1 flex-col items-start gap-4 overflow-auto p-4 select-none sm:p-8"
        >
          {/* Floating instruction hint */}
          <AnimatePresence>
            {showPulsingHint &&
              canAddAnnotations &&
              !previewFailed &&
              (imageLoaded || numPages) && (
                <motion.div
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  className="portal-accent-bg pointer-events-none z-30 mx-auto flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold shadow-(--shadow-control)"
                >
                  <Info className="size-4 shrink-0" aria-hidden="true" />
                  <span>Click anywhere to drop feedback pins!</span>
                </motion.div>
              )}
          </AnimatePresence>

          {previewFailed || !assetUrl ? (
            <div
              role="alert"
              className="text-muted-foreground m-auto space-y-3 text-center text-sm"
            >
              <p>Could not open the preview.</p>
              <div className="flex flex-wrap justify-center gap-2">
                {onRetryPreview && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={onRetryPreview}
                  >
                    Retry preview
                  </Button>
                )}
                {downloadAction}
              </div>
            </div>
          ) : assetType === "image" ? (
            <div className="bg-background relative mx-auto max-w-full shrink-0">
              {!imageLoaded && (
                <p role="status" className="p-4 text-sm">
                  Loading preview…
                </p>
              )}
              {/* eslint-disable-next-line @next/next/no-img-element -- Private preview uses the rendered image as the pin coordinate box. */}
              <img
                src={assetUrl}
                alt="Asset preview"
                className="block max-h-[600px] max-w-full object-contain"
                onLoad={() => setImageLoaded(true)}
                onError={() => setPreviewFailed(true)}
              />
              {imageLoaded && renderPins(null)}
            </div>
          ) : (
            <Document
              file={assetUrl}
              onLoadSuccess={onDocumentLoadSuccess}
              onSourceError={() => setPreviewFailed(true)}
              onLoadError={() => setPreviewFailed(true)}
              className="mx-auto flex min-w-fit shrink-0 flex-col gap-4"
              loading={
                <p
                  role="status"
                  className="flex items-center gap-2 p-6 text-sm"
                >
                  <Loader2
                    className="size-4 motion-safe:animate-spin"
                    aria-hidden="true"
                  />{" "}
                  Opening PDF…
                </p>
              }
            >
              {width > 0 &&
                Array.from({ length: numPages ?? 0 }, (_, index) => {
                  const page = index + 1;
                  return (
                    <ProofPdfPage
                      key={page}
                      number={page}
                      width={Math.floor(width * zoom)}
                      visible={
                        visiblePages.has(page) ||
                        activePage === page ||
                        pendingPin?.page === page
                      }
                      onError={() => setPreviewFailed(true)}
                    >
                      {renderPins(page)}
                    </ProofPdfPage>
                  );
                })}
            </Document>
          )}
        </div>

        {/* 3. Thread side panel */}
        <AnimatePresence>
          {selectedPinId && selectedAnnotation && (
            <ThreadSidePanel
              annotation={selectedAnnotation}
              onClose={() => setSelectedPinId(null)}
              onReply={handleAddReply}
              onResolve={handleResolveAnnotation}
              currentUserId={currentUserId}
              currentUserRole={currentUserRole}
              isAgency={isAgency}
            />
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

// ─── Sub-Component: Saved Active Pin ──────────────────────────────────────────
interface AnnotationPinProps {
  annotation: Annotation;
  onSelect: () => void;
  active: boolean;
}

function AnnotationPin({ annotation, onSelect, active }: AnnotationPinProps) {
  const [hovered, setHovered] = useState(false);
  if (!annotation.metadata) return null;
  const { x, y } = annotation.metadata;

  return (
    <div
      className="absolute z-30"
      style={{
        left: `${x}%`,
        top: `${y}%`,
        transform: "translate(-50%, -50%)",
      }}
    >
      <motion.button
        type="button"
        aria-label={`Feedback pin ${annotation.metadata.pinNumber}`}
        aria-pressed={active}
        onClick={onSelect}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={() => setHovered(true)}
        onBlur={() => setHovered(false)}
        initial={{ scale: 0 }}
        animate={{ scale: 1 }}
        transition={{ type: "spring", stiffness: 350, damping: 15 }}
        className={cn(
          "annotation-pin-bubble ring-background transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background flex size-6 items-center justify-center rounded-full text-xs font-semibold tabular-nums shadow-(--shadow-control) ring-2 select-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none active:scale-95",
          active
            ? "bg-warning text-warning-foreground z-40 scale-110 hover:opacity-95"
            : "portal-accent-bg",
        )}
      >
        {annotation.metadata.pinNumber}
      </motion.button>

      {/* Hover / focus tooltip preview */}
      <AnimatePresence>
        {hovered && !active && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 5 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.15, delay: 0.2 }}
            className="border-border bg-popover text-popover-foreground pointer-events-none absolute bottom-8 left-1/2 z-50 w-48 -translate-x-1/2 rounded-lg border px-2.5 py-2 text-xs shadow-(--shadow-popover)"
          >
            <p className="text-foreground truncate leading-none font-semibold">
              {annotation.author.name || annotation.author.email}
            </p>
            <p className="text-muted-foreground mt-1 line-clamp-2">
              {annotation.body}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ─── Sub-Component: Pending Pin ──────────────────────────────────────────────
function PendingPin({ x, y }: { x: number; y: number }) {
  return (
    <motion.div
      initial={{ scale: 0 }}
      animate={{ scale: 1 }}
      className="border-accent-blue bg-accent-blue-soft text-accent-blue ring-background absolute z-40 flex size-6 items-center justify-center rounded-full border-2 border-dashed text-xs font-semibold ring-2"
      style={{
        left: `${x}%`,
        top: `${y}%`,
        transform: "translate(-50%, -50%)",
      }}
    >
      ?
    </motion.div>
  );
}
