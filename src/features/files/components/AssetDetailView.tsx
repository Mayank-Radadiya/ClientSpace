"use client";

import { useState } from "react";
import { format } from "date-fns";
import { MessageSquare } from "lucide-react";
import { LifecycleRail } from "@/components/ui/lifecycle-rail";
import type { ProjectFile } from "../types";
import { Button } from "@/components/ui/button";
import { FileCommentsSheet } from "@/features/comments/components/FileCommentsSheet";
import { AssetPreview } from "./AssetPreview";
import { FileVersionHistory } from "./FileVersionHistory";

type Role = "owner" | "admin" | "member" | "client";

type AssetDetailViewProps = {
  projectId: string;
  assetId: string;
  assetName: string;
  approvalStatus: ProjectFile["approvalStatus"];
  mimeType: string;
  previewUrl?: string | null;
  storagePath?: string | null;
  updatedAt: string | Date;
  currentUserId: string;
  currentUserRole: Role;
};

export function AssetDetailView({
  assetId,
  assetName,
  approvalStatus,
  mimeType,
  previewUrl = null,
  storagePath = null,
  updatedAt,
  currentUserId,
  currentUserRole,
}: AssetDetailViewProps) {
  const [commentsOpen, setCommentsOpen] = useState(false);

  return (
    <div className="h-full min-w-0 overflow-auto px-4 py-5 sm:px-6">
      <div className="mx-auto grid max-w-5xl min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.8fr)]">
        <header className="min-w-0 lg:col-span-2">
          <h1 className="text-2xl font-semibold tracking-tight wrap-anywhere">
            {assetName}
          </h1>
          <div className="text-muted-foreground mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm">
            <span className="wrap-anywhere">{mimeType}</span>
            <span>
              Updated{" "}
              <time
                className="tabular-nums"
                dateTime={new Date(updatedAt).toISOString()}
              >
                {format(new Date(updatedAt), "MMM d, yyyy")}
              </time>
            </span>
          </div>
        </header>
        <AssetPreview
          key={previewUrl}
          assetName={assetName}
          mimeType={mimeType}
          url={previewUrl}
          storagePath={storagePath}
        />
        <div className="min-w-0 space-y-4">
          <section
            aria-labelledby="file-approval-title"
            className="bg-card space-y-3 rounded-(--radius-panel) border p-4 shadow-(--shadow-panel)"
          >
            <h2 id="file-approval-title" className="text-sm font-semibold">
              File review
            </h2>
            <LifecycleRail kind="file" status={approvalStatus} />
            <Button
              variant="outline"
              size="sm"
              className="pointer-coarse:min-h-11"
              onClick={() => setCommentsOpen(true)}
            >
              <MessageSquare /> Comments
            </Button>
          </section>
          <FileVersionHistory assetId={assetId} />
        </div>
      </div>

      <FileCommentsSheet
        open={commentsOpen}
        onOpenChange={setCommentsOpen}
        assetId={assetId}
        assetName={assetName}
        currentUserId={currentUserId}
        currentUserRole={currentUserRole}
      />
    </div>
  );
}
