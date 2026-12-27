"use client";

// src/features/files/components/FileVersionHistory.tsx
// Displays file version history for an asset. Uses fileRouter.getVersionHistory.

import { trpc } from "@/trpc/client";
import { Button } from "@/components/ui/button";
import { FileTimestamp } from "./FileTimestamp";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { History, RotateCcw, RefreshCw } from "lucide-react";

// FIX: File version history was never displayed — no component consumed fileRouter.getVersionHistory

interface FileVersionHistoryProps {
  assetId: string;
}

export function FileVersionHistory({ assetId }: FileVersionHistoryProps) {
  const { data, isLoading, error, refetch, isRefetching } =
    trpc.file.getVersionHistory.useQuery({ assetId });

  if (isLoading) {
    return (
      <Card className="rounded-(--radius-panel) shadow-(--shadow-panel)">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm font-medium">
            <History className="h-4 w-4" />
            Version history
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Card className="rounded-(--radius-panel) shadow-(--shadow-panel)">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm font-medium">
            <History className="h-4 w-4" />
            Version history
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p role="alert" className="text-destructive text-sm">
            {error.message}
          </p>
          <Button
            variant="outline"
            size="sm"
            className="mt-2"
            onClick={() => refetch()}
          >
            <RefreshCw className="mr-1 h-3 w-3" />
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  const versions = data ?? [];

  if (versions.length === 0) {
    return (
      <Card className="rounded-(--radius-panel) shadow-(--shadow-panel)">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm font-medium">
            <History className="h-4 w-4" />
            Version history
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground text-sm">No previous versions.</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="rounded-(--radius-panel) shadow-(--shadow-panel)">
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="flex items-center gap-2 text-sm font-medium">
          <History className="h-4 w-4" />
          Version history ({versions.length})
        </CardTitle>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Refresh version history"
          className="size-8 pointer-coarse:size-11"
          onClick={() => refetch()}
          disabled={isRefetching}
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${isRefetching ? "motion-safe:animate-spin" : ""}`}
          />
        </Button>
      </CardHeader>
      <CardContent>
        <div className="space-y-2">
          {versions.map((version) => (
            <div
              key={version.id}
              className="flex items-center justify-between border-b py-2 text-sm last:border-b-0"
            >
              <div className="flex items-center gap-3">
                <RotateCcw className="text-muted-foreground h-4 w-4 shrink-0" />
                <div>
                  <p className="font-medium">Version {version.versionNumber}</p>
                  <p className="text-muted-foreground text-xs tabular-nums">
                    <FileTimestamp value={version.createdAt} />
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
