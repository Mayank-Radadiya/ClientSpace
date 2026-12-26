import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import { ProjectDetailPage } from "@/features/projects/project-detail/ProjectDetailPage";
import { ShareLinksDialog } from "@/features/share-links/components/ShareLinksDialog";
import { createTRPCContext } from "@/lib/trpc/init";
import {
  getCachedMembers,
  getCachedMilestones,
  getCachedProject,
  getProjectActivity,
  getProjectAssets,
  getProjectInvoices,
} from "@/features/projects/server/cache";
import { withRLS } from "@/db/createDrizzleClient";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
interface ProjectPageProps {
  params: Promise<{ projectId: string }>;
}

type NextControlError = Error & { digest?: string };

function isNextControlError(error: unknown): error is NextControlError {
  return (
    error instanceof Error &&
    typeof (error as NextControlError).digest === "string" &&
    (error as NextControlError).digest!.startsWith("NEXT_")
  );
}

export default async function ProjectPage({ params }: ProjectPageProps) {
  const { projectId } = await params;

  const ctx = await createTRPCContext();
  if (!ctx) redirect("/login");
  if (ctx.role === "client")
    redirect(`/portal/projects/${encodeURIComponent(projectId)}`);

  const orgId = ctx.orgId;
  const role = ctx.role as "owner" | "admin" | "member";

  const [project, milestones, members, assets, invoices, activity] =
    await Promise.all([
      getCachedProject(ctx, projectId),
      getCachedMilestones(ctx, projectId),
      getCachedMembers(ctx, projectId),
      getProjectAssets(ctx, projectId),
      getProjectInvoices(ctx, projectId),
      getProjectActivity(ctx, projectId, 50),
    ]).catch((error: unknown) => {
      if (!isNextControlError(error)) {
        console.error("[ProjectDetailPage] fetch failed", {
          projectId,
          orgId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
      throw error;
    });

  if (!project) return notFound();

  // Fetch current user's display info for presence tracking
  // SECURITY: Only fetch name + avatarUrl — no email, role, or plan data
  let currentUserName = "Team Member";
  let currentUserAvatarUrl: string | null = null;

  try {
    const userProfile = await withRLS(
      { userId: ctx.userId, orgId },
      async (tx) => {
        return tx.query.users.findFirst({
          where: eq(users.id, ctx.userId),
          columns: { name: true, avatarUrl: true },
        });
      },
    );
    if (userProfile) {
      currentUserName = userProfile.name;
      currentUserAvatarUrl = userProfile.avatarUrl ?? null;
    }
  } catch (err) {
    // Non-fatal: presence will use fallback name/avatar
    console.error(
      "[ProjectPage] Failed to fetch user profile for presence:",
      err,
    );
  }

  await connection();
  const joinedAt = new Date().getTime();

  return (
    <>
      <div className="bg-background flex justify-end border-b px-4 py-2 sm:px-6">
        <ShareLinksDialog entityType="project" entityId={projectId} />
      </div>
      <ProjectDetailPage
        orgId={orgId}
        projectId={projectId}
        role={role}
        initialProject={project}
        initialMilestones={milestones}
        initialMembers={members}
        initialAssets={assets}
        initialInvoices={invoices}
        initialActivity={activity}
        currentUser={{
          userId: ctx.userId,
          name: currentUserName,
          avatarUrl: currentUserAvatarUrl,
          activeTab: "milestones",
          joinedAt,
          isClient: false,
        }}
      />
    </>
  );
}
