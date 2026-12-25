import { findOrgProject, getActiveOrgRole } from "@/db/tenantReferences";
import { clientAccessCacheTag } from "@/lib/client-access-cache";
import { createDrizzleClient, withRLS } from "@/db/createDrizzleClient";
import { unstable_cache } from "next/cache";
import { and, eq, desc, inArray, or, sql } from "drizzle-orm";
import { projects, projectMembers } from "@/db/schema";
import { paginateProjects, type ProjectListInput } from "./projectPagination";

/**
 * Queries a list of projects for an organization.
 *
 * Cache Tag: `org-{orgId}-projects`
 * Invalidation: Invalidated by `createProject`, `updateProject`, `deleteProject` Server Actions.
 */
export async function getProjectList(
  orgId: string,
  userId: string,
  { search, status, priority, overdue, limit, cursor }: ProjectListInput,
) {
  const ctx = { orgId, userId };
  const today = new Date().toISOString().slice(0, 10);
  const overdueCondition = sql<boolean>`${projects.deadline} < ${today}::date
    and ${projects.status} not in ('completed', 'archived')`;
  const [cursorTime, cursorId] = cursor?.split("/") ?? [];
  const pattern = search ? `%${search.replace(/[\\%_]/g, "\\$&")}%` : undefined;
  const scope = and(
    eq(projects.orgId, orgId),
    cursorId
      ? sql`(${projects.createdAt}, ${projects.id}) < (${cursorTime}::timestamptz, ${cursorId}::uuid)`
      : cursor
        ? sql`(${projects.createdAt}, ${projects.id}) < (
            select anchor.created_at, anchor.id from ${projects} as anchor
            where anchor.id = ${cursor}::uuid and anchor.org_id = ${orgId}::uuid
          )`
        : undefined,
    pattern
      ? or(
          sql`${projects.name} ilike ${pattern}`,
          sql`${projects.description} ilike ${pattern}`,
        )
      : undefined,
    status?.length ? inArray(projects.status, status) : undefined,
    priority?.length ? inArray(projects.priority, priority) : undefined,
    overdue ? overdueCondition : undefined,
  );
  const order = [desc(projects.createdAt), desc(projects.id)];
  const access = await withRLS(ctx, async (tx) => {
    const role = await getActiveOrgRole(tx, ctx);
    if (!role) return null;
    if (role === "owner" || role === "admin") return { role };

    // Key restricted lists by their currently visible rows so a reassignment
    // takes effect even before cache invalidation propagates.
    const rows = await tx
      .select({ id: projects.id })
      .from(projects)
      .where(scope)
      .orderBy(...order)
      .limit(limit + 1);
    return { role, visibleIds: rows.map(({ id }) => id) };
  });
  if (!access || access.visibleIds?.length === 0)
    return { items: [], nextCursor: undefined };
  const rows = await unstable_cache(
    async () => {
      try {
        const db = await createDrizzleClient({ orgId, userId });
        return await db.query.projects.findMany({
          where: and(
            scope,
            access.visibleIds
              ? inArray(projects.id, access.visibleIds)
              : undefined,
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
          extras: {
            isOverdue: sql<boolean>`(${overdueCondition})`.as("is_overdue"),
            // Preserve PostgreSQL's microsecond precision across page boundaries.
            cursorTime:
              sql<string>`to_char(${projects.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`.as(
                "cursor_time",
              ),
          },
          with: {
            milestones: { columns: { completed: true, status: true } },
            client: {
              columns: {
                id: true,
                companyName: true,
                email: true,
                contactName: true,
              },
            },
          },
          orderBy: order,
          limit: limit + 1,
        });
      } catch (error) {
        console.error("[getProjectList] Database read failed:", error);
        throw new Error("Failed to fetch projects list.");
      }
    },
    [
      "projects-list",
      orgId,
      userId,
      access.role,
      JSON.stringify({
        today,
        search,
        status,
        priority,
        overdue,
        limit,
        cursor,
      }),
      ...(access.visibleIds ?? []),
    ],
    {
      tags: [`org-${orgId}-projects`, clientAccessCacheTag(orgId)],
      revalidate: false,
    },
  )();
  const { items, nextCursor } = paginateProjects(rows, limit);
  return {
    items: items.map(({ cursorTime: _cursorTime, milestones, ...project }) => ({
      ...project,
      milestoneProgress: milestones.length
        ? Math.round(
            (100 *
              milestones.filter(
                (milestone) =>
                  milestone.completed || milestone.status === "done",
              ).length) /
              milestones.length,
          )
        : null,
    })),
    nextCursor,
  };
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
          where: and(eq(projects.id, projectId), eq(projects.orgId, orgId)),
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
