"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { Check, FileText, MessageSquare } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { getFilePreviewType } from "@/features/files/preview-type";
import { FileDownloadButton } from "@/features/files/components/FileDownloadButton";
import { trpc } from "@/trpc/client";
import { SlideToApprove } from "./SlideToApprove";
import { PortalProofDialog } from "./PortalProofDialog";
import { updateAssetStatusAction } from "../server/actions";
import type { Annotation } from "../proofing/types";

type ReviewStatus = "approved" | "changes_requested";
type Asset = {
  id: string;
  orgId: string;
  name: string;
  type: string;
  approvalStatus: string;
  currentVersion?: {
    versionNumber: number | null;
    storagePath?: string;
  } | null;
  signedUrl: string | null;
  openAnnotationsCount: number;
  hasAnnotations: boolean;
  initialAnnotations: Annotation[];
};

export interface PortalAssetListProps {
  assets: Asset[];
  projectId: string;
  currentUserId: string;
  currentUserName: string;
  currentUserAvatar?: string;
  currentUserRole: string;
}

function awaitsApproval(status: string) {
  return status === "pending_review" || status === "changes_requested";
}

function StatusBadge({ status }: { status: string }) {
  if (status === "approved")
    return (
      <Badge dot variant="success">
        Approved
      </Badge>
    );
  if (status === "changes_requested")
    return (
      <Badge dot variant="error">
        Changes requested
      </Badge>
    );
  return (
    <Badge dot variant="warning">
      Pending review
    </Badge>
  );
}

function AssetCard({
  asset,
  pending,
  onChange,
  onReview,
  onRetry,
}: {
  asset: Asset;
  pending: boolean;
  onChange: (status: ReviewStatus) => void;
  onReview: (trigger: HTMLButtonElement) => void;
  onRetry: () => void;
}) {
  const canReview = awaitsApproval(asset.approvalStatus);
  const previewType = getFilePreviewType(asset.type);
  const reducedMotion = useReducedMotion();
  return (
    <div style={{ perspective: 800 }}>
      <motion.div
        initial={false}
        animate={{
          rotateY:
            !reducedMotion && asset.approvalStatus === "approved" ? 180 : 0,
        }}
        transition={{ type: "spring", stiffness: 200, damping: 25 }}
        style={{ transformStyle: "preserve-3d" }}
      >
        <div
          className="bg-card border-border flex flex-col gap-3 rounded-xl border p-4 shadow-(--shadow-panel)"
          style={{
            backfaceVisibility: "hidden",
            transform:
              !reducedMotion && asset.approvalStatus === "approved"
                ? "rotateY(180deg)"
                : undefined,
          }}
          aria-busy={pending}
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
            <StatusBadge status={asset.approvalStatus} />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {previewType && asset.signedUrl ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={(event) => onReview(event.currentTarget)}
                className="flex-1 text-xs pointer-coarse:min-h-11"
              >
                <MessageSquare aria-hidden="true" />
                {canReview ? "Review & annotate" : "Review feedback"}
              </Button>
            ) : (
              <span className="text-muted-foreground text-xs">
                {previewType
                  ? "Preview unavailable"
                  : "Preview unavailable for this file type"}
              </span>
            )}
            {previewType &&
              !asset.signedUrl &&
              asset.currentVersion?.storagePath && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={onRetry}
                >
                  Retry preview
                </Button>
              )}
            {asset.currentVersion?.storagePath && (
              <FileDownloadButton
                storagePath={asset.currentVersion.storagePath}
                fileName={asset.name}
              />
            )}
            {canReview && (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={pending}
                  onClick={() => onChange("approved")}
                  className="border-success/35 text-success hover:bg-success-soft flex-1 text-xs pointer-coarse:min-h-11"
                >
                  <Check aria-hidden="true" /> Approve
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={pending}
                  onClick={() => onChange("changes_requested")}
                  className="border-danger/35 text-danger hover:bg-danger-soft flex-1 text-xs pointer-coarse:min-h-11"
                >
                  Request changes
                </Button>
              </>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
}

export function PortalAssetList({
  assets,
  projectId,
  ...viewer
}: PortalAssetListProps) {
  const router = useRouter();
  const [pending, setPending] = useState<ReadonlySet<string>>(() => new Set());
  const pendingIds = useRef(new Set<string>());
  const bulkPending = useRef(false);
  const [confirmed, setConfirmed] = useState<{
    source: Asset[];
    statuses: Record<string, ReviewStatus>;
  }>({ source: assets, statuses: {} });
  const [activeId, setActiveId] = useState<string | null>(null);
  const proofTrigger = useRef<HTMLButtonElement | null>(null);
  const [bulkCount, setBulkCount] = useState(0);
  const bulkMutation = trpc.portal.bulkApproveForProject.useMutation();

  const statuses = confirmed.source === assets ? confirmed.statuses : {};
  const currentAssets = assets.map((asset) => ({
    ...asset,
    approvalStatus: statuses[asset.id] ?? asset.approvalStatus,
  }));
  const hasPending = currentAssets.some((asset) =>
    awaitsApproval(asset.approvalStatus),
  );
  const selected = currentAssets.find((asset) => asset.id === activeId);
  const selectedType = selected && getFilePreviewType(selected.type);

  function applyStatuses(changes: Record<string, ReviewStatus>) {
    setConfirmed((previous) => ({
      source: assets,
      statuses: {
        ...(previous.source === assets ? previous.statuses : {}),
        ...changes,
      },
    }));
    router.refresh();
  }

  async function changeStatus(assetId: string, status: ReviewStatus) {
    if (bulkPending.current || pendingIds.current.has(assetId)) return;
    pendingIds.current.add(assetId);
    setPending(new Set(pendingIds.current));
    try {
      const result = await updateAssetStatusAction({
        assetId,
        projectId,
        status,
      });
      if ("error" in result) {
        toast.error(
          result.error || "Could not update the file. Please try again.",
        );
        return;
      }
      applyStatuses({ [assetId]: status });
      if (status === "changes_requested") toast.success("Changes requested.");
    } catch {
      toast.error("Could not update the file. Please try again.");
    } finally {
      pendingIds.current.delete(assetId);
      setPending(new Set(pendingIds.current));
    }
  }

  async function approveAll() {
    if (bulkPending.current || pendingIds.current.size > 0) {
      throw new Error("Wait for the current review update and try again.");
    }
    bulkPending.current = true;
    try {
      const result = await bulkMutation.mutateAsync({ projectId });
      applyStatuses(
        Object.fromEntries(result.approvedIds.map((id) => [id, "approved"])),
      );
      setBulkCount(result.approvedIds.length);
    } finally {
      bulkPending.current = false;
    }
  }

  if (currentAssets.length === 0)
    return (
      <div className="bg-card border-border flex flex-col items-center gap-2 rounded-xl border p-8 text-center shadow-(--shadow-panel)">
        <FileText className="text-muted-foreground size-5" aria-hidden="true" />
        <p className="text-foreground text-sm font-medium">No files yet</p>
        <p className="text-muted-foreground text-xs">
          Files shared by your agency or uploaded below will appear here.
        </p>
      </div>
    );

  return (
    <div className="space-y-4">
      {selected && selectedType && selected.signedUrl && (
        <PortalProofDialog
          key={selected.id}
          asset={{
            ...selected,
            signedUrl: selected.signedUrl,
            storagePath: selected.currentVersion?.storagePath,
          }}
          assetType={selectedType}
          trigger={proofTrigger}
          onClose={() => {
            setActiveId(null);
            router.refresh();
          }}
          canAddAnnotations={awaitsApproval(selected.approvalStatus)}
          {...viewer}
        />
      )}
      <div className="space-y-3">
        {currentAssets.map((asset) => (
          <AssetCard
            key={asset.id}
            asset={asset}
            pending={pending.has(asset.id) || bulkMutation.isPending}
            onChange={(status) => {
              void changeStatus(asset.id, status);
            }}
            onRetry={() => router.refresh()}
            onReview={(trigger) => {
              proofTrigger.current = trigger;
              setActiveId(asset.id);
            }}
          />
        ))}
      </div>
      {bulkCount > 0 && !hasPending && (
        <p
          role="status"
          className="border-success/35 bg-success-soft text-success rounded-xl border p-4 text-sm font-medium"
        >
          {bulkCount} {bulkCount === 1 ? "file" : "files"} approved
        </p>
      )}
      {hasPending && (
        <div className="bg-card border-border space-y-2 rounded-xl border p-4 shadow-(--shadow-panel)">
          <p className="text-sm font-semibold">Final approval</p>
          <SlideToApprove
            label="Slide to approve all"
            sublabel="Approve all files awaiting review in this project."
            onApproved={approveAll}
            disabled={pending.size > 0}
          />
        </div>
      )}
    </div>
  );
}
