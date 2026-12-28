"use client";

import { useRef, useState, type RefObject } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogPopup,
  DialogTitle,
} from "@/components/ui/dialog";
import { FileDownloadButton } from "@/features/files/components/FileDownloadButton";
import type { Annotation } from "../proofing/types";

const ProofingCanvas = dynamic(
  () =>
    import("../proofing/ProofingCanvas").then(
      (module) => module.ProofingCanvas,
    ),
  {
    ssr: false,
    loading: () => (
      <div
        role="status"
        className="text-muted-foreground flex h-full items-center justify-center gap-2 text-sm"
      >
        <Loader2
          className="size-4 motion-safe:animate-spin"
          aria-hidden="true"
        />{" "}
        Loading proofing canvas…
      </div>
    ),
  },
);

type ProofDialogProps = {
  asset: {
    id: string;
    orgId: string;
    name: string;
    signedUrl: string;
    initialAnnotations: Annotation[];
    storagePath?: string;
  };
  assetType: "image" | "pdf";
  canAddAnnotations: boolean;
  onClose: () => void;
  trigger: RefObject<HTMLButtonElement | null>;
  currentUserId: string;
  currentUserName: string;
  currentUserAvatar?: string;
  currentUserRole: string;
};

export function PortalProofDialog({
  asset,
  assetType,
  canAddAnnotations,
  onClose,
  trigger,
  ...viewer
}: ProofDialogProps) {
  const router = useRouter();
  const close = useRef<HTMLButtonElement>(null);
  const [retry, setRetry] = useState(0);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogPopup
        showCloseButton={false}
        bottomStickOnMobile={false}
        finalFocus={trigger}
        initialFocus={close}
        className="portal-dialog bg-background h-[90dvh] max-w-6xl gap-0 overflow-hidden"
      >
        <header className="border-border bg-muted/20 flex items-center justify-between gap-2 border-b px-4 py-3 sm:px-6">
          <div className="min-w-0">
            <DialogTitle className="truncate text-base">
              {asset.name}
            </DialogTitle>
            {canAddAnnotations && (
              <DialogDescription className="mt-0.5 text-xs">
                Select a location on the file to add feedback.
              </DialogDescription>
            )}
          </div>
          <DialogClose
            ref={close}
            aria-label="Close proofing canvas"
            render={<Button variant="ghost" size="icon-sm" />}
            className="shrink-0 pointer-coarse:size-11"
          >
            <X aria-hidden="true" />
          </DialogClose>
        </header>
        <div className="relative min-h-0 flex-1 overflow-hidden">
          <ProofingCanvas
            key={`${asset.id}:${asset.signedUrl}:${retry}`}
            assetUrl={asset.signedUrl}
            assetType={assetType}
            assetId={asset.id}
            orgId={asset.orgId}
            initialAnnotations={asset.initialAnnotations}
            canAddAnnotations={canAddAnnotations}
            onRetryPreview={() => {
              router.refresh();
              setRetry((value) => value + 1);
            }}
            downloadAction={
              asset.storagePath && (
                <FileDownloadButton
                  storagePath={asset.storagePath}
                  fileName={asset.name}
                />
              )
            }
            {...viewer}
          />
        </div>
      </DialogPopup>
    </Dialog>
  );
}
