import { z } from "zod";
import { getFilePreviewType } from "@/features/files/preview-type";
import { signProjectFile } from "@/features/files/server/preview";
import { notFoundOnInaccessible } from "@/features/portal/server/route-errors";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { getUser } from "@/lib/auth/getUser";
import { getSessionContext } from "@/lib/auth/session";
import { getServerCaller } from "@/trpc/server";
import { AssetDetailView } from "@/features/files/components/AssetDetailView";
import { ShareLinksDialog } from "@/features/share-links/components/ShareLinksDialog";

type AssetPageProps = {
  params: Promise<{ projectId: string; assetId: string }>;
};

export default async function AssetPage({ params }: AssetPageProps) {
  const { projectId, assetId } = await params;

  if (
    !z.uuid().safeParse(projectId).success ||
    !z.uuid().safeParse(assetId).success
  )
    notFound();

  const user = await getUser();
  if (!user) redirect("/login");

  const ctx = await getSessionContext();
  if (!ctx) redirect("/login");

  const caller = await getServerCaller();
  if (!caller) redirect("/login");

  const asset = await caller.file
    .getAssetById({ assetId })
    .catch(notFoundOnInaccessible);
  if (!asset || asset.projectId !== projectId) notFound();

  const previewUrl =
    asset.storagePath && getFilePreviewType(asset.type)
      ? await signProjectFile(asset.storagePath)
      : null;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="bg-background flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2 sm:px-6">
        <Link
          href={`/projects/${projectId}/files`}
          className="flex min-h-8 items-center gap-1 rounded-md text-sm text-(--link) underline-offset-4 hover:underline pointer-coarse:min-h-11"
        >
          <ChevronLeft aria-hidden className="size-4" /> Project files
        </Link>
        {ctx.role !== "client" && (
          <ShareLinksDialog entityType="asset" entityId={assetId} />
        )}
      </header>
      <div className="min-h-0 flex-1">
        <AssetDetailView
          projectId={projectId}
          assetId={assetId}
          assetName={asset.name}
          approvalStatus={asset.approvalStatus}
          mimeType={asset.type}
          previewUrl={previewUrl}
          storagePath={asset.storagePath}
          updatedAt={asset.updatedAt}
          currentUserId={user.id}
          currentUserRole={ctx.role}
        />
      </div>
    </div>
  );
}
