import { findOrgProject, hasActiveOrgAccess } from "@/db/tenantReferences";
import { clientAccessCacheTag } from "@/lib/client-access-cache";
import { createDrizzleClient, withRLS } from "@/db/createDrizzleClient";
import { unstable_cache } from "next/cache";
import { and, eq, gt, desc } from "drizzle-orm";
import { projects, projectMembers } from "@/db/schema";

/**
 * Queries a list of projects for an organization.
 * 
 * Cache Tag: `org-{orgId}-projects`
 * Invalidation: Invalidated by `createProject`, `updateProject`, `deleteProject` Server Actions.
 */
export async function getProjectList(
  orgId: string,
  userId: string,
  cursor?: string,
) {
  const ctx = { orgId, userId };
  if (!(await withRLS(ctx, (tx) => hasActiveOrgAccess(tx, ctx)))) return [];
  return unstable_cache(
    async () => {
      try {
        const db = await createDrizzleClient({ orgId, userId });
        return await db.query.projects.findMany({
          where: and(
            eq(projects.orgId, orgId),
            cursor ? gt(projects.id, cursor) : undefined
          ),
          columns: {
            id: true,
            orgId: true,
            clientId: true,
            name: true,
            description: true,
            status: true,
            priority: true,
            startDate: true,
            deadline: true,
            budget: true,
            tags: true,
            createdAt: true,
            updatedAt: true,
          },
          with: {
            client: {
              columns: {
                id: true,
                companyName: true,
                email: true,
                contactName: true,
              },
            },
          },
          orderBy: [desc(projects.createdAt)],
          limit: 50,
        });
      } catch (error) {
        console.error("[getProjectList] Database read failed:", error);
        throw new Error("Failed to fetch projects list.");
      }
    },
    ["projects-list", orgId, userId, cursor ?? ""],
    {
      tags: [`org-${orgId}-projects`, clientAccessCacheTag(orgId)],
      revalidate: false,
    },
  )();
}

/**
 * Queries a single project by ID.
 * 
 * Cache Tag: `org-{orgId}-project-{projectId}`
 * Invalidation: Invalidated by `updateProject`, `deleteProject` Server Actions.
 */
export async function getProjectDetail(
  orgId: string,
  userId: string,
  projectId: string,
) {
  if (
    !(await withRLS({ orgId, userId }, (tx) =>
      findOrgProject(tx, orgId, projectId),
    ))
  )
    return null;
  return unstable_cache(
    async () => {
      try {
        const db = await createDrizzleClient({ orgId, userId });
        const project = await db.query.projects.findFirst({
          where: and(
            eq(projects.id, projectId),
            eq(projects.orgId, orgId)
          ),
          columns: {
            id: true,
            orgId: true,
            clientId: true,
            name: true,
            description: true,
            status: true,
            priority: true,
            startDate: true,
            deadline: true,
            budget: true,
            tags: true,
            createdAt: true,
            updatedAt: true,
          },
          with: {
            client: {
              columns: {
                id: true,
                companyName: true,
                email: true,
                contactName: true,
              },
            },
          },
        });
        return project ?? null;
      } catch (error) {
        console.error("[getProjectDetail] Database read failed:", error);
        throw new Error("Failed to fetch project details.");
      }
    },
    ["project-detail", orgId, userId, projectId],
    {
      tags: [`org-${orgId}-project-${projectId}`, clientAccessCacheTag(orgId)],
      revalidate: false,
    },
  )();
}

/**
 * Queries the list of project members assigned to a project.
 * 
 * Cache Tag: `org-{orgId}-project-{projectId}-members`
 * Invalidation: Invalidated by member updates on `revalidateMembersCache`.
 */
export async function getProjectMembers(
  orgId: string,
  userId: string,
  projectId: string,
) {
  if (
    !(await withRLS({ orgId, userId }, (tx) =>
      findOrgProject(tx, orgId, projectId),
    ))
  )
    return [];
  return unstable_cache(
    async () => {
      try {
        const db = await createDrizzleClient({ orgId, userId });
        return await db.query.projectMembers.findMany({
          where: eq(projectMembers.projectId, projectId),
          columns: {
            projectId: true,
            userId: true,
            assignedAt: true,
          },
          with: {
            user: {
              columns: {
                id: true,
                name: true,
                email: true,
                avatarUrl: true,
              },
            },
          },
        });
      } catch (error) {
        console.error("[getProjectMembers] Database read failed:", error);
        throw new Error("Failed to fetch project members.");
      }
    },
    ["project-members", orgId, userId, projectId],
    {
      tags: [
        `org-${orgId}-project-${projectId}-members`,
        clientAccessCacheTag(orgId),
      ],
      revalidate: false,
    },
  )();
}
