import { findOrgProject, getActiveOrgRole } from "@/db/tenantReferences";
import { clientAccessCacheTag } from "@/lib/client-access-cache";
import { createDrizzleClient, withRLS } from "@/db/createDrizzleClient";
import { unstable_cache } from "next/cache";
import { and, count, eq, desc, inArray, or, sql } from "drizzle-orm";
import {
  clients,
  milestones,
  organizations,
  planLimits,
  projects,
  projectMembers,
} from "@/db/schema";
import { paginateProjects, type ProjectListInput } from "./projectPagination";

const projectColumns = {
  id: projects.id,
  orgId: projects.orgId,
  clientId: projects.clientId,
  name: projects.name,
  description: projects.description,
  status: projects.status,
  priority: projects.priority,
  startDate: projects.startDate,
  deadline: projects.deadline,
  budget: projects.budget,
  tags: projects.tags,
  createdAt: projects.createdAt,
  updatedAt: projects.updatedAt,
};

const clientColumns = {
  id: clients.id,
  companyName: clients.companyName,
  email: clients.email,
  contactName: clients.contactName,
};

function isProjectOverdue(today = new Date().toISOString().slice(0, 10)) {
  return sql<boolean>`${projects.deadline} < ${today}::date
    and ${projects.status} not in ('completed', 'archived')`;
}

/** Count visible projects independently of the current search or page. */
export async function getProjectCounts(ctx: { orgId: string; userId: string }) {
  return withRLS(ctx, async (tx) => {
    const role = await getActiveOrgRole(tx, ctx);
    if (!role) return null;
    const rows = await tx
      .select({
        status: projects.status,
        count: count(),
        overdue: sql<number>`(count(*) filter (where ${isProjectOverdue()}))::int`,
      })
      .from(projects)
      .where(eq(projects.orgId, ctx.orgId))
      .groupBy(projects.status);
    const total = rows.reduce((sum, row) => sum + row.count, 0);
    const overdue = rows.reduce((sum, row) => sum + row.overdue, 0);
    const statusCounts = Object.fromEntries(
      rows.map((row) => [row.status, row.count]),
    );

    const [limits] =
      role === "owner" || role === "admin"
        ? await tx
            .select({ limit: planLimits.maxProjects })
            .from(organizations)
            .innerJoin(planLimits, eq(organizations.plan, planLimits.plan))
            .where(eq(organizations.id, ctx.orgId))
            .limit(1)
        : [];
    return { total, overdue, statusCounts, planLimit: limits?.limit ?? null };
  });
}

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
  const overdueCondition = isProjectOverdue(today);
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
          sql`exists (select 1 from unnest(${projects.tags}) as project_tag(value)
            where project_tag.value ilike ${pattern})`,
          sql`exists (select 1 from ${clients} as search_client
            where search_client.id = ${projects.clientId}
              and search_client.org_id = ${orgId}::uuid
              and (search_client.company_name ilike ${pattern}
                or search_client.contact_name ilike ${pattern}
                or search_client.email ilike ${pattern}))`,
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
        return await db
          .select({
            id: projects.id,
            client: clientColumns,
            project: {
              ...projectColumns,
              isOverdue: sql<boolean>`(${overdueCondition})`,
              milestoneProgress: sql<number | null>`(
            select round(100.0 * count(*) filter (where progress.completed or progress.status = 'done')
              / nullif(count(*), 0))::int
            from ${milestones} as progress
            where progress.project_id = ${projects.id}
              and progress.org_id = ${orgId}::uuid
          )`,
            },
            // Preserve PostgreSQL's microsecond precision across page boundaries.
            cursorTime: sql<string>`to_char(${projects.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
          })
          .from(projects)
          .leftJoin(
            clients,
            and(eq(clients.id, projects.clientId), eq(clients.orgId, orgId)),
          )
          .where(
            and(
              scope,
              access.visibleIds
                ? inArray(projects.id, access.visibleIds)
                : undefined,
            ),
          )
          .orderBy(...order)
          .limit(limit + 1);
      } catch (error) {
        console.error("[getProjectList] Database read failed:", error);
        throw new Error("Failed to fetch projects list.");
      }
    },
    [
      "projects-list-v3",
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
    items: items.map(({ project, client }) => ({ ...project, client })),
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
        const [project] = await db
          .select({ ...projectColumns, client: clientColumns })
          .from(projects)
          .leftJoin(
            clients,
            and(eq(clients.id, projects.clientId), eq(clients.orgId, orgId)),
          )
          .where(and(eq(projects.id, projectId), eq(projects.orgId, orgId)))
          .limit(1);
        return project ?? null;
      } catch (error) {
        console.error("[getProjectDetail] Database read failed:", error);
        throw new Error("Failed to fetch project details.");
      }
    },
    ["project-detail-v2", orgId, userId, projectId],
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
