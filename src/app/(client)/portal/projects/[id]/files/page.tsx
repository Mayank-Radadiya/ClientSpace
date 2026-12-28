import { z } from "zod";
import { notFoundOnInaccessible } from "@/features/portal/server/route-errors";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { getServerCaller } from "@/trpc/server";
import { getSessionContext } from "@/lib/auth/session";
import { withRLS } from "@/db/createDrizzleClient";
import { clients, folders, projects, users } from "@/db/schema";
import { PortalAssetList } from "@/features/portal/components/PortalAssetList";
import { ClientFileUploader } from "@/features/portal/components/ClientFileUploader";

type ProjectFilesPageProps = {
  params: Promise<{ id: string }>;
};

export default async function PortalProjectFilesPage({
  params,
}: ProjectFilesPageProps) {
  const { id: projectId } = await params;
  if (!z.uuid().safeParse(projectId).success) notFound();
  const caller = await getServerCaller();
  const session = await getSessionContext();

  if (!caller || !session) redirect("/login");

  const project = await caller.portal
    .projectById({ projectId })
    .catch(notFoundOnInaccessible);
  const [assets, orgBranding] = await Promise.all([
    caller.portal.projectAssets({ projectId }).catch(notFoundOnInaccessible),
    caller.portal.orgBranding(),
  ]);

  if (!orgBranding) {
    notFound();
  }

  // Load the current user's profile details to show proper avatars and names in comments
  const userProfile = await withRLS(session, async (tx) => {
    return tx.query.users.findFirst({
      where: eq(users.id, session.userId),
      columns: { name: true, avatarUrl: true },
    });
  });

  const folder = await withRLS(session, async (tx) => {
    const client = await tx.query.clients.findFirst({
      where: and(
        eq(clients.userId, session.userId),
        eq(clients.orgId, session.orgId),
      ),
      columns: { id: true, orgId: true },
    });
    if (!client) return null;

    const ownedProject = await tx.query.projects.findFirst({
      where: and(
        eq(projects.id, projectId),
        eq(projects.clientId, client.id),
        eq(projects.orgId, client.orgId),
      ),
      columns: { id: true },
    });
    if (!ownedProject) return null;

    return tx.transaction(async (trx) => {
      const existing = await trx.query.folders.findFirst({
        where: and(
          eq(folders.projectId, projectId),
          eq(folders.name, "Client Uploads"),
        ),
      });
      if (existing) return existing;

      const [created] = await trx
        .insert(folders)
        .values({
          projectId,
          name: "Client Uploads",
          parentId: null,
          orgId: client.orgId,
        })
        .returning();

      return created ?? null;
    });
  });

  if (!folder) {
    notFound();
  }

  return (
    <div className="max-w-4xl space-y-6">
      <Link
        href={`/portal/projects/${projectId}`}
        className="portal-accent-text inline-flex items-center gap-1.5 text-sm font-medium"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Back to project
      </Link>

      <header className="border-border border-b pb-5">
        <h1 className="text-foreground text-2xl font-semibold tracking-tight">
          Project files
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">{project.name}</p>
      </header>

      <PortalAssetList
        assets={assets}
        projectId={projectId}
        currentUserId={session.userId}
        currentUserName={userProfile?.name ?? "Client User"}
        currentUserAvatar={userProfile?.avatarUrl ?? undefined}
        currentUserRole={session.role}
      />

      <ClientFileUploader
        projectId={projectId}
        folderId={folder.id}
        orgPlan={orgBranding.plan}
      />
    </div>
  );
}
