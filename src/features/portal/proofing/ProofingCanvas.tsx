"use client";

import { useEffect, useRef, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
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
  const [pendingPin, setPendingPin] = useState<{
    x: number;
    y: number;
    page: number | null;
  } | null>(null);
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [showPulsingHint, setShowPulsingHint] = useState(
    initialAnnotations.length === 0,
  );
  const [isSaving, setIsSaving] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const touchTimerRef = useRef<NodeJS.Timeout | null>(null);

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

  // Click / Tap coordinate calculations
  const calculateCoords = (
    e: React.MouseEvent<HTMLButtonElement>,
    pageNum: number | null,
  ) => {
    // Keyboard activation (Enter/Space) fires click with detail === 0; drop pin centered.
    if (e.detail === 0) {
      return { x: 50, y: 50, page: pageNum };
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const x = parseFloat(
      (((e.clientX - rect.left) / rect.width) * 100).toFixed(2),
    );
    const y = parseFloat(
      (((e.clientY - rect.top) / rect.height) * 100).toFixed(2),
    );
    return {
      x: Math.max(0, Math.min(x, 100)),
      y: Math.max(0, Math.min(y, 100)),
      page: pageNum,
    };
  };

  const handleCanvasClick = (
    e: React.MouseEvent<HTMLButtonElement>,
    pageNum: number | null,
  ) => {
    if (!canAddAnnotations) return;

    // Discard hints
    setShowPulsingHint(false);

    // If clicked exactly on a saved pin, do nothing (let the pin click handle it)
    if ((e.target as HTMLElement).closest(".annotation-pin-bubble")) {
      return;
    }

    const coords = calculateCoords(e, pageNum);
    setPendingPin(coords);
    setSelectedPinId(null); // Close active thread
  };

  // Mobile Long-press (500ms) support
  const handleTouchStart = (
    e: React.TouchEvent<HTMLButtonElement>,
    pageNum: number | null,
  ) => {
    if (!canAddAnnotations) return;
    const touch = e.touches[0];
    if (!touch) return;

    // Trigger long press after 500ms
    touchTimerRef.current = setTimeout(() => {
      const rect = e.currentTarget.getBoundingClientRect();
      const x = parseFloat(
        (((touch.clientX - rect.left) / rect.width) * 100).toFixed(2),
      );
      const y = parseFloat(
        (((touch.clientY - rect.top) / rect.height) * 100).toFixed(2),
      );

      setPendingPin({
        x: Math.max(0, Math.min(x, 100)),
        y: Math.max(0, Math.min(y, 100)),
        page: pageNum,
      });
      setSelectedPinId(null);
      toast.success("Tap location selected!");
    }, 500);
  };

  const handleTouchEnd = () => {
    if (touchTimerRef.current) {
      clearTimeout(touchTimerRef.current);
    }
  };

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
        prev.filter((a) => a.id !== selectedPinId),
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

  return (
    <div
      className={cn(
        "bg-card border-border flex flex-col overflow-hidden transition-shadow duration-200 ease-out md:flex-row",
        isFullscreen
          ? "fixed inset-4 z-50 h-[calc(100vh-32px)] rounded-xl border shadow-(--shadow-popover)"
          : "h-full w-full",
      )}
    >
      {/* 1. Sidebar Index Panel */}
      <AnnotationsSidebar
        annotations={annotations.filter((a) => !a.resolved)}
        resolvedAnnotations={annotations.filter((a) => a.resolved)}
        onSelectPin={handleSelectSidebarPin}
        openCount={annotations.filter((a) => !a.resolved).length}
      />

      {/* 2. Interactive Main Proofing Frame */}
      <div className="bg-muted/30 relative flex min-w-0 flex-1 flex-col">
        {/* Top Control Bar */}
        <div className="border-border bg-card flex items-center justify-between border-b px-4 py-2.5">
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

            <Button
              type="button"
              variant="outline"
              size="icon-xs"
              aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
              onClick={() => setIsFullscreen(!isFullscreen)}
              className="hover:bg-muted"
            >
              <Maximize2 className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </div>

        {/* Scrollable Workspace */}
        <div
          ref={containerRef}
          className="relative flex min-h-0 flex-1 flex-col items-start gap-4 overflow-auto p-4 select-none sm:p-8"
        >
          {/* Floating instruction hint */}
          <AnimatePresence>
            {showPulsingHint && canAddAnnotations && (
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

          {/* Canvas Render Logic */}
          <div className="border-border bg-background relative mx-auto shrink-0 overflow-hidden rounded-xl border shadow-(--shadow-panel)">
            {assetType === "image" ? (
              <div className="relative inline-block max-w-full">
                {/* Image underlay */}
                {/* eslint-disable-next-line @next/next/no-img-element -- dynamic signed asset preview needs intrinsic aspect box for pin coordinates */}
                <img
                  src={assetUrl}
                  alt="Asset Preview"
                  className="pointer-events-none block max-h-[600px] w-auto object-contain"
                />

                {/* Keyboard-accessible click / touch overlay */}
                <button
                  type="button"
                  disabled={!canAddAnnotations}
                  aria-label="Add feedback pin on asset"
                  className={cn(
                    "focus-visible:ring-ring/70 pointer-events-auto absolute inset-0 z-20 appearance-none bg-transparent p-0 focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset",
                    canAddAnnotations ? "cursor-crosshair" : "cursor-default",
                  )}
                  onClick={(e) => handleCanvasClick(e, null)}
                  onTouchStart={(e) => handleTouchStart(e, null)}
                  onTouchEnd={handleTouchEnd}
                />

                {/* Render pins */}
                {annotations
                  .filter(
                    (a) =>
                      !a.resolved && a.metadata && a.metadata.page === null,
                  )
                  .map((ann) => (
                    <AnnotationPin
                      key={ann.id}
                      annotation={ann}
                      onSelect={() => handleSelectSidebarPin(ann.id, null)}
                      active={selectedPinId === ann.id}
                    />
                  ))}

                {/* Render unsaved pending pin */}
                {pendingPin && pendingPin.page === null && (
                  <PendingPin x={pendingPin.x} y={pendingPin.y} />
                )}

                {/* Render inline comment popover */}
                {pendingPin && pendingPin.page === null && (
                  <InlinePopover
                    x={pendingPin.x}
                    y={pendingPin.y}
                    onSave={handleAddAnnotation}
                    onCancel={() => setPendingPin(null)}
                    isSaving={isSaving}
                  />
                )}
              </div>
            ) : (
              /* PDF Support (Phase E) */
              <div className="bg-muted/15 relative max-w-full space-y-8 p-4">
                <Document
                  file={assetUrl}
                  onLoadSuccess={onDocumentLoadSuccess}
                  loading={
                    <div className="flex flex-col items-center justify-center gap-2 p-12">
                      <Loader2
                        className="text-accent-blue size-8 animate-spin"
                        aria-hidden="true"
                      />
                      <span className="text-foreground text-sm font-medium">
                        Opening PDF...
                      </span>
                    </div>
                  }
                >
                  {Array.from(new Array(numPages ?? 0), (_, index) => {
                    const pageNum = index + 1;
                    return (
                      <div
                        key={pageNum}
                        id={`pdf-page-${pageNum}`}
                        className="bg-background border-border relative mx-auto overflow-hidden rounded-lg border shadow-(--shadow-panel)"
                        style={{ width: "fit-content" }}
                      >
                        <Page
                          pageNumber={pageNum}
                          width={650}
                          loading={
                            <div className="bg-background/50 flex h-[800px] w-[650px] items-center justify-center">
                              <Loader2
                                className="text-muted-foreground size-6 animate-spin"
                                aria-hidden="true"
                              />
                            </div>
                          }
                        />

                        {/* Keyboard-accessible page click capture overlay */}
                        <button
                          type="button"
                          disabled={!canAddAnnotations}
                          aria-label={`Add feedback pin on page ${pageNum}`}
                          className={cn(
                            "focus-visible:ring-ring/70 pointer-events-auto absolute inset-0 z-20 appearance-none bg-transparent p-0 focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset",
                            canAddAnnotations
                              ? "cursor-crosshair"
                              : "cursor-default",
                          )}
                          onClick={(e) => handleCanvasClick(e, pageNum)}
                          onTouchStart={(e) => handleTouchStart(e, pageNum)}
                          onTouchEnd={handleTouchEnd}
                        />

                        {/* Render Page Pins */}
                        {annotations
                          .filter(
                            (a) =>
                              !a.resolved &&
                              a.metadata &&
                              a.metadata.page === pageNum,
                          )
                          .map((ann) => (
                            <AnnotationPin
                              key={ann.id}
                              annotation={ann}
                              onSelect={() =>
                                handleSelectSidebarPin(ann.id, pageNum)
                              }
                              active={selectedPinId === ann.id}
                            />
                          ))}

                        {/* Unsaved page pin */}
                        {pendingPin && pendingPin.page === pageNum && (
                          <PendingPin x={pendingPin.x} y={pendingPin.y} />
                        )}

                        {/* Inline popover inside page coordinate space */}
                        {pendingPin && pendingPin.page === pageNum && (
                          <InlinePopover
                            x={pendingPin.x}
                            y={pendingPin.y}
                            onSave={handleAddAnnotation}
                            onCancel={() => setPendingPin(null)}
                            isSaving={isSaving}
                          />
                        )}
                      </div>
                    );
                  })}
                </Document>
              </div>
            )}
          </div>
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
            : "portal-accent-bg hover:opacity-95",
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
