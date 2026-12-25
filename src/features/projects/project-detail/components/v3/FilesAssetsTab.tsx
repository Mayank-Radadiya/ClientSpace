"use client";

import { FilesPageClient } from "@/features/files/components/FilesPageClient";

export function FilesAssetsTab({
  projectId,
  canManage,
  onFilesChanged,
}: {
  projectId: string;
  canManage: boolean;
  onFilesChanged: () => void;
}) {
  return (
    <section aria-label="Project files">
      <FilesPageClient
        projectId={projectId}
        canManage={canManage}
        onFilesChanged={onFilesChanged}
        embedded
      />
    </section>
  );
}
