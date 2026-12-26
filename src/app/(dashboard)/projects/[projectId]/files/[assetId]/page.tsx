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

  const user = await getUser();
  if (!user) redirect("/login");

  const ctx = await getSessionContext();
  if (!ctx) redirect("/login");

  const caller = await getServerCaller();
  if (!caller) notFound();

  const asset = await caller.file.getAssetById({ assetId }).catch(() => null);
  if (!asset || asset.projectId !== projectId) notFound();

  return (
    <div className="flex h-full min-h-0 flex-col">
      {ctx.role !== "client" && (
        <div className="bg-background flex justify-end border-b px-4 py-2 sm:px-6">
          <ShareLinksDialog entityType="asset" entityId={assetId} />
        </div>
      )}
      <div className="min-h-0 flex-1">
        <AssetDetailView
          projectId={projectId}
          assetId={assetId}
          assetName={asset.name}
          approvalStatus={asset.approvalStatus}
          mimeType={asset.type}
          updatedAt={asset.updatedAt}
          currentUserId={user.id}
          currentUserRole={ctx.role}
        />
      </div>
    </div>
  );
}
