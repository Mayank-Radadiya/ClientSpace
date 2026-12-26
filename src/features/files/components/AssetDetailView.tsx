"use client";

import { useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { MessageSquare } from "lucide-react";
import { LifecycleRail } from "@/components/ui/lifecycle-rail";
import type { ProjectFile } from "../types";
import { Button } from "@/components/ui/button";
import { FileCommentsSheet } from "@/features/comments/components/FileCommentsSheet";
import { FileVersionHistory } from "./FileVersionHistory";

type Role = "owner" | "admin" | "member" | "client";

type AssetDetailViewProps = {
  projectId: string;
  assetId: string;
  assetName: string;
  approvalStatus: ProjectFile["approvalStatus"];
  mimeType: string;
  updatedAt: string | Date;
  currentUserId: string;
  currentUserRole: Role;
};

export function AssetDetailView({
  assetId,
  assetName,
  approvalStatus,
  mimeType,
  updatedAt,
  currentUserId,
  currentUserRole,
}: AssetDetailViewProps) {
  const [commentsOpen, setCommentsOpen] = useState(false);

  return (
    <div className="relative h-full w-full overflow-auto p-6">
      <div className="mx-auto w-full max-w-4xl space-y-4">
        <h1 className="text-2xl font-semibold tracking-tight wrap-anywhere">
          {assetName}
        </h1>
        <LifecycleRail
          kind="file"
          status={approvalStatus}
          className="bg-card rounded-md p-3"
        />
        <p className="text-muted-foreground text-sm">{mimeType}</p>
        <p className="text-muted-foreground text-sm">
          Updated{" "}
          {formatDistanceToNow(new Date(updatedAt), { addSuffix: true })}
        </p>
      </div>

      <div className="mx-auto mt-8 w-full max-w-4xl">
        <FileVersionHistory assetId={assetId} />
      </div>

      <Button
        variant="outline"
        size="sm"
        className="fixed right-6 bottom-6 z-10 gap-2 shadow-lg"
        onClick={() => setCommentsOpen(true)}
      >
        <MessageSquare className="h-4 w-4" />
        Comments
      </Button>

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
