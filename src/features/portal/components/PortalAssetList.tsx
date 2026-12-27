"use client";

/**
 * PortalAssetList — asset review hub for the client portal
 *
 * Behaviours:
 *   • Individual assets: click "Approve" to flip the card (rotateY 180°)
 *     – Card-flip is a micro-interaction only; does NOT trigger Inngest
 *   • "Review & Annotate" opens the collaborative proofing canvas in full-viewport overlay
 *   • "Request Changes" button stays unchanged for assets in any non-approved state
 *   • Final SlideToApprove appears when ≥1 asset is in pending_review / changes_requested
 *     and there are no pre-existing fully-approved blocks
 *   • Successful slide triggers bulkApproveForProject (tRPC) which:
 *       - Updates all asset statuses → approved
 *       - Marks next milestone as completed
 *       - Fires 'project/milestone.completed' Inngest event
 *   • Full-page success overlay (AnimatePresence) auto-dismisses after 3s
 *   • Confetti fires inside SlideToApprove on server confirmation
 */

import { useMemo, useState, useCallback } from "react";
import dynamic from "next/dynamic";
import { AnimatePresence, motion } from "motion/react";
import { Check, FileText, Loader2, MessageSquare, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { trpc } from "@/trpc/client";
import { SlideToApprove } from "./SlideToApprove";
import { updateAssetStatusAction } from "@/features/portal/server/actions";
import type { Annotation } from "../proofing/types";

// Keep ProofingCanvas client-only so pdfjs-dist is never evaluated on SSR (avoids DOMMatrix crash).
const ProofingCanvas = dynamic(
  () => import("../proofing/ProofingCanvas").then((mod) => mod.ProofingCanvas),
  {
    ssr: false,
    loading: () => (
      <div className="text-muted-foreground flex h-full items-center justify-center gap-2 text-sm">
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        Loading proofing canvas…
      </div>
    ),
  },
);

// ─── Types ────────────────────────────────────────────────────────────────────
type AssetStatus = "pending_review" | "approved" | "changes_requested";

export interface PortalAssetListProps {
  assets: Array<{
    id: string;
    orgId: string;
    name: string;
    type: string;
    approvalStatus: string;
    currentVersion?: { versionNumber: number | null } | null;
    signedUrl: string | null;
    openAnnotationsCount: number;
    hasAnnotations: boolean;
    initialAnnotations: Annotation[];
  }>;
  projectId: string;
  currentUserId: string;
  currentUserName: string;
  currentUserAvatar?: string;
  currentUserRole: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function toStatus(status: string): AssetStatus {
  if (status === "approved") return "approved";
  if (status === "changes_requested") return "changes_requested";
  return "pending_review";
}

function StatusBadge({ status }: { status: AssetStatus }) {
  switch (status) {
    case "approved":
      return (
        <Badge dot variant="success">
          Approved
        </Badge>
      );
    case "changes_requested":
      return (
        <Badge dot variant="error">
          Changes requested
        </Badge>
      );
    default:
      return (
        <Badge dot variant="warning">
          Pending review
        </Badge>
      );
  }
}

// ─── Card-flip back face ──────────────────────────────────────────────────────
function ApprovedBackFace() {
  return (
    <div
      className="border-success/40 bg-success-soft text-success absolute inset-0 flex flex-col items-center justify-center gap-1.5 rounded-xl border shadow-(--shadow-panel)"
      style={{
        backfaceVisibility: "hidden",
        transform: "rotateY(180deg)",
      }}
    >
      <motion.div
        initial={{ scale: 0 }}
        animate={{ scale: 1 }}
        transition={{
          type: "spring",
          stiffness: 300,
          damping: 20,
          delay: 0.15,
        }}
        className="bg-success/15 flex size-10 items-center justify-center rounded-full"
      >
        <Check className="size-5" aria-hidden="true" />
      </motion.div>
      <p className="text-sm font-semibold">Approved</p>
    </div>
  );
}

// ─── Asset card with flip animation ──────────────────────────────────────────
interface AssetCardProps {
  asset: PortalAssetListProps["assets"][number] & { status: AssetStatus };
  bulkApprovalDone: boolean;
  onIndividualApprove: (id: string) => void;
  onRequestChanges: (id: string) => void;
  isPending: boolean;
  onReview: () => void;
}

function AssetCard({
  asset,
  bulkApprovalDone,
  onIndividualApprove,
  onRequestChanges,
  isPending,
  onReview,
}: AssetCardProps) {
  const [flipped, setFlipped] = useState(
    asset.status === "approved" || bulkApprovalDone,
  );

  const handleApprove = () => {
    setFlipped(true);
    onIndividualApprove(asset.id);
  };

  // When bulk approval completes, flip all cards
  const isApproved = bulkApprovalDone || flipped || asset.status === "approved";

  return (
    <div
      style={{ perspective: "800px" }}
      className="relative min-h-[168px] sm:min-h-[132px]"
    >
      <motion.div
        animate={{ rotateY: isApproved ? 180 : 0 }}
        transition={{ type: "spring", stiffness: 200, damping: 25 }}
        className="relative h-full min-h-[168px] w-full sm:min-h-[132px]"
        style={{
          transformStyle: "preserve-3d",
        }}
      >
        {/* Front face */}
        <div
          className="bg-card border-border absolute inset-0 flex flex-col justify-between gap-3 rounded-xl border p-4 shadow-(--shadow-panel)"
          style={{ backfaceVisibility: "hidden" }}
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-foreground truncate text-sm font-semibold">
                  {asset.name}
                </p>
                {asset.openAnnotationsCount > 0 ? (
                  <Badge dot size="sm" variant="warning">
                    {asset.openAnnotationsCount} open feedback
                  </Badge>
                ) : asset.hasAnnotations ? (
                  <Badge dot size="sm" variant="success">
                    All resolved
                  </Badge>
                ) : null}
              </div>
              <p className="text-muted-foreground text-xs tabular-nums">
                Version {asset.currentVersion?.versionNumber ?? 1}
              </p>
            </div>
            <StatusBadge status={asset.status} />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onReview}
              className="flex-1 text-xs pointer-coarse:min-h-11"
            >
              <MessageSquare className="size-3.5" aria-hidden="true" />
              Review &amp; annotate
            </Button>

            {asset.status !== "approved" && !bulkApprovalDone ? (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isPending}
                  onClick={handleApprove}
                  className="border-success/35 text-success hover:bg-success-soft hover:border-success/50 flex-1 text-xs pointer-coarse:min-h-11"
                >
                  <Check className="size-3.5" aria-hidden="true" />
                  Approve
                </Button>
                {asset.status === "pending_review" ||
                asset.status === "changes_requested" ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isPending}
                    onClick={() => onRequestChanges(asset.id)}
                    className="border-danger/35 text-danger hover:bg-danger-soft hover:border-danger/50 flex-1 text-xs pointer-coarse:min-h-11"
                  >
                    Request changes
                  </Button>
                ) : null}
              </>
            ) : null}
          </div>
        </div>

        {/* Back face */}
        <ApprovedBackFace />
      </motion.div>
    </div>
  );
}

// ─── Full-page success overlay ────────────────────────────────────────────────
function SuccessOverlay({ onDismiss }: { onDismiss: () => void }) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      className="bg-background/70 fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 px-6 backdrop-blur-xs"
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label="Dismiss approval"
        onClick={onDismiss}
        className="focus-visible:ring-ring absolute inset-0 cursor-default focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
      />
      <motion.div
        initial={{ scale: 0.94, y: 12, opacity: 0 }}
        animate={{ scale: 1, y: 0, opacity: 1 }}
        exit={{ scale: 0.96, opacity: 0 }}
        transition={{ duration: 0.2 }}
        className="bg-popover border-border relative flex max-w-sm flex-col items-center gap-4 rounded-xl border p-8 text-center shadow-(--shadow-popover)"
      >
        <div className="bg-success-soft text-success flex size-14 items-center justify-center rounded-full">
          <Check className="size-7" aria-hidden="true" />
        </div>

        <div>
          <h2 className="text-foreground text-lg font-semibold">
            All assets approved
          </h2>
          <p className="text-muted-foreground mt-1 text-sm">
            Your agency has been notified and your project is moving forward.
          </p>
        </div>

        <Button type="button" variant="outline" size="sm" onClick={onDismiss}>
          Dismiss
        </Button>
      </motion.div>
    </motion.div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────
export function PortalAssetList({
  assets,
  projectId,
  currentUserId,
  currentUserName,
  currentUserAvatar,
  currentUserRole,
}: PortalAssetListProps) {
  // Local status overrides (optimistic for individual approvals)
  const [localStatuses, setLocalStatuses] = useState<
    Record<string, AssetStatus>
  >({});
  const [isPending, setIsPending] = useState(false);
  const [bulkApprovalDone, setBulkApprovalDone] = useState(false);
  const [showSuccessOverlay, setShowSuccessOverlay] = useState(false);
  const [activeProofingAsset, setActiveProofingAsset] = useState<
    AssetCardProps["asset"] | null
  >(null);

  const bulkMutation = trpc.portal.bulkApproveForProject.useMutation();

  // Merge DB statuses with local optimistic state
  const mergedAssets = useMemo(
    () =>
      assets.map((asset) => ({
        ...asset,
        status: localStatuses[asset.id] ?? toStatus(asset.approvalStatus),
      })),
    [assets, localStatuses],
  );

  // Determine if the slide-to-approve should be visible
  const hasPendingAssets = mergedAssets.some(
    (a) => a.status === "pending_review" || a.status === "changes_requested",
  );

  const shouldShowSlider = hasPendingAssets && !bulkApprovalDone;

  // ── Individual approve (card-flip only, no Inngest) ─────────────────────
  const handleIndividualApprove = useCallback(
    (assetId: string) => {
      const previous =
        localStatuses[assetId] ??
        toStatus(
          assets.find((a) => a.id === assetId)?.approvalStatus ??
            "pending_review",
        );

      setLocalStatuses((prev) => ({ ...prev, [assetId]: "approved" }));
      setIsPending(true);

      updateAssetStatusAction({ assetId, projectId, status: "approved" })
        .then((result) => {
          if ("error" in result) {
            setLocalStatuses((prev) => ({ ...prev, [assetId]: previous }));
            toast.error(result.error || "Failed to approve file.");
          }
          // Individual approval does NOT trigger Inngest — only final slide does
        })
        .catch(() => {
          setLocalStatuses((prev) => ({ ...prev, [assetId]: previous }));
          toast.error("Network error. Please try again.");
        })
        .finally(() => setIsPending(false));
    },
    [assets, localStatuses, projectId],
  );

  // ── Request changes ─────────────────────────────────────────────────────
  const handleRequestChanges = useCallback(
    (assetId: string) => {
      const previous =
        localStatuses[assetId] ??
        toStatus(
          assets.find((a) => a.id === assetId)?.approvalStatus ??
            "pending_review",
        );

      setLocalStatuses((prev) => ({ ...prev, [assetId]: "changes_requested" }));
      setIsPending(true);

      updateAssetStatusAction({
        assetId,
        projectId,
        status: "changes_requested",
      })
        .then((result) => {
          if ("error" in result) {
            setLocalStatuses((prev) => ({ ...prev, [assetId]: previous }));
            toast.error(result.error || "Failed to request changes.");
            return;
          }
          toast.success("Changes requested.");
        })
        .catch(() => {
          setLocalStatuses((prev) => ({ ...prev, [assetId]: previous }));
          toast.error("Network error. Please try again.");
        })
        .finally(() => setIsPending(false));
    },
    [assets, localStatuses, projectId],
  );

  // ── Bulk approval (called by SlideToApprove.onApproved) ────────────────
  const handleBulkApprove = useCallback(async () => {
    await bulkMutation.mutateAsync({ projectId });
    // On success → SlideToApprove enters success state, then we show overlay
    setBulkApprovalDone(true);
    setShowSuccessOverlay(true);
    // Auto-dismiss overlay after 3s
    setTimeout(() => setShowSuccessOverlay(false), 3000);
  }, [bulkMutation, projectId]);

  // ── Empty state ─────────────────────────────────────────────────────────
  if (mergedAssets.length === 0) {
    return (
      <div className="bg-card border-border flex flex-col items-center justify-center gap-2 rounded-xl border p-8 text-center shadow-(--shadow-panel)">
        <span className="bg-muted text-muted-foreground flex size-10 items-center justify-center rounded-lg">
          <FileText className="size-5" aria-hidden="true" />
        </span>
        <p className="text-foreground text-sm font-medium">No files yet</p>
        <p className="text-muted-foreground text-xs">
          Files shared by your agency or uploaded below will appear here.
        </p>
      </div>
    );
  }

  return (
    <>
      {/* Success overlay */}
      <AnimatePresence>
        {showSuccessOverlay && (
          <SuccessOverlay onDismiss={() => setShowSuccessOverlay(false)} />
        )}
      </AnimatePresence>

      {/* Proofing Canvas Modal Dialog overlay */}
      <AnimatePresence>
        {activeProofingAsset && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-(--inv-backdrop) p-4 backdrop-blur-[2px]"
          >
            <motion.div
              initial={{ scale: 0.97, y: 8 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.97, y: 8 }}
              transition={{ duration: 0.2 }}
              className="bg-background border-border relative flex h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border shadow-(--shadow-popover)"
            >
              {/* Modal header */}
              <div className="border-border bg-muted/20 flex items-center justify-between border-b px-6 py-4">
                <div>
                  <h2 className="text-foreground text-base font-semibold tracking-tight">
                    {activeProofingAsset.name}
                  </h2>
                  <p className="text-muted-foreground mt-0.5 text-xs">
                    Click anywhere on the file to add pins and drop review
                    comments.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Close proofing canvas"
                  onClick={() => setActiveProofingAsset(null)}
                  className="text-muted-foreground hover:text-foreground pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                >
                  <X className="size-5" aria-hidden="true" />
                </Button>
              </div>

              {/* Proofing canvas frame */}
              <div className="relative flex-1 overflow-hidden">
                <ProofingCanvas
                  key={`${activeProofingAsset.orgId}:${activeProofingAsset.id}`}
                  assetUrl={activeProofingAsset.signedUrl ?? ""}
                  assetType={
                    activeProofingAsset.type.includes("pdf") ? "pdf" : "image"
                  }
                  assetId={activeProofingAsset.id}
                  orgId={activeProofingAsset.orgId}
                  initialAnnotations={
                    activeProofingAsset.initialAnnotations ?? []
                  }
                  canAddAnnotations={
                    activeProofingAsset.status !== "approved" &&
                    !bulkApprovalDone
                  }
                  currentUserId={currentUserId}
                  currentUserName={currentUserName}
                  currentUserAvatar={currentUserAvatar}
                  currentUserRole={currentUserRole}
                />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="space-y-4">
        {/* Asset cards */}
        <div className="space-y-3">
          {mergedAssets.map((asset) => (
            <AssetCard
              key={asset.id}
              asset={asset}
              bulkApprovalDone={bulkApprovalDone}
              onIndividualApprove={handleIndividualApprove}
              onRequestChanges={handleRequestChanges}
              isPending={isPending}
              onReview={() => setActiveProofingAsset(asset)}
            />
          ))}
        </div>

        {/* Final bulk approval — only visible when pending assets exist */}
        <AnimatePresence>
          {shouldShowSlider && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              transition={{ type: "spring", stiffness: 300, damping: 28 }}
              className="bg-card border-border space-y-2 rounded-xl border p-4 shadow-(--shadow-panel)"
            >
              <div className="space-y-0.5">
                <p className="text-sm font-semibold">Final approval</p>
                <p className="text-muted-foreground text-xs">
                  Approving all assets notifies your agency and advances your
                  project milestone.
                </p>
              </div>
              <SlideToApprove
                label="Slide to approve all"
                sublabel="This will mark all pending assets as approved"
                onApproved={handleBulkApprove}
                disabled={isPending}
              />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Permanent approved state banner (shown after bulk approval) */}
        <AnimatePresence>
          {bulkApprovalDone && (
            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.2 }}
              className="border-success/35 bg-success-soft flex items-center gap-3 rounded-xl border p-4 shadow-(--shadow-panel)"
            >
              <div className="bg-success/15 text-success flex size-9 shrink-0 items-center justify-center rounded-full">
                <Check className="size-4" aria-hidden="true" />
              </div>
              <div>
                <p className="text-success text-sm font-semibold">
                  All assets approved
                </p>
                <p className="text-muted-foreground text-xs">
                  Your agency has been notified. Approval is final.
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </>
  );
}
