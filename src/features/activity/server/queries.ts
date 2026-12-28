import { CLIENT_VISIBLE_ACTIVITY_EVENTS } from "@/lib/activity/visibility";
import { findOrgProject, getActiveOrgRole } from "@/db/tenantReferences";
import { clientAccessCacheTag } from "@/lib/client-access-cache";
import { createDrizzleClient, withRLS } from "@/db/createDrizzleClient";
import { unstable_cache } from "next/cache";
import { and, eq, desc, inArray, sql } from "drizzle-orm";
import { activityLogs, orgMemberships } from "@/db/schema";

/**
 * Cached query to retrieve activity logs for an organization, optionally scoped by project.
 *
 * Cache Tag: `org-{orgId}-activity`
 * Invalidation: Invalidated by events that generate new activity entries.
 */
export async function getActivityLogsCached(
  orgId: string,
  userId: string,
  projectId?: string | null,
  limit = 20,
  cursor?: { at: string; id: string },
) {
  const ctx = { orgId, userId };
  const role = await withRLS(ctx, async (tx) => {
    const activeRole = await getActiveOrgRole(tx, ctx);
    if (
      !activeRole ||
      (projectId && !(await findOrgProject(tx, orgId, projectId)))
    )
      return null;
    return activeRole;
  });
  if (!role) return null;

  const result = await unstable_cache(
    async () => {
      try {
        const db = await createDrizzleClient({ orgId, userId });

        const conditions = [
          eq(activityLogs.orgId, orgId),
          role === "client"
            ? inArray(activityLogs.eventType, CLIENT_VISIBLE_ACTIVITY_EVENTS)
            : undefined,
          projectId ? eq(activityLogs.projectId, projectId) : undefined,
          cursor
            ? sql`(${activityLogs.createdAt}, ${activityLogs.id}) < (${cursor.at}::timestamptz, ${cursor.id}::uuid)`
            : undefined,
        ];

        const rows = await db.query.activityLogs.findMany({
          where: and(...conditions),
          orderBy: [desc(activityLogs.createdAt), desc(activityLogs.id)],
          // JavaScript Date drops the microseconds required by the next page.
          extras: ({ createdAt }) => ({
            cursorAt:
              sql<string>`to_char(${createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`.as(
                "cursor_at",
              ),
          }),
          limit: limit + 1,
          with: {
            actor: {
              columns: { id: true, name: true, avatarUrl: true, email: true },
            },
            project: { columns: { id: true, name: true } },
          },
        });

        const hasMore = rows.length > limit;
        const items = hasMore ? rows.slice(0, limit) : rows;

        // Resolve roles for actors in parallel
        const actorIds = Array.from(new Set(items.map((i) => i.actorId)));
        const memberships =
          actorIds.length > 0
            ? await db.query.orgMemberships.findMany({
                where: and(
                  eq(orgMemberships.orgId, orgId),
                  inArray(orgMemberships.userId, actorIds),
                ),
                columns: { userId: true, role: true },
              })
            : [];

        const roleByUserId = new Map(
          memberships.map((m) => [m.userId, m.role]),
        );

        const page = items.map(({ cursorAt, ...row }) => ({
          cursorAt,
          log: {
            ...row,
            actor: row.actor
              ? {
                  ...row.actor,
                  role: roleByUserId.get(row.actorId) ?? null,
                }
              : null,
            actorRole: roleByUserId.get(row.actorId) ?? null,
          },
        }));
        const lastItem = page.at(-1);
        return {
          logs: page.map(({ log }) => log),
          nextCursor:
            hasMore && lastItem
              ? { at: lastItem.cursorAt, id: lastItem.log.id }
              : undefined,
        };
      } catch (error) {
        console.error("[getActivityLogsCached] Database read failed:", error);
        throw new Error("Failed to fetch activity logs.");
      }
    },
    [
      "activity-logs-tuple",
      orgId,
      userId,
      role,
      projectId ?? "all",
      String(limit),
      cursor?.at ?? "",
      cursor?.id ?? "",
    ],
    {
      tags: [`org-${orgId}-activity`, clientAccessCacheTag(orgId)],
      revalidate: false,
    },
  )();

  // An organization-wide result can contain projects a client no longer owns
  // or a member is no longer assigned to.
  if (
    !projectId &&
    (role === "client" || role === "member") &&
    result.logs.length
  ) {
    const visible = await withRLS(ctx, (tx) =>
      tx.query.activityLogs.findMany({
        where: and(
          eq(activityLogs.orgId, orgId),
          inArray(
            activityLogs.id,
            result.logs.map(({ id }) => id),
          ),
        ),
        columns: { id: true },
      }),
    );
    const visibleIds = new Set(visible.map(({ id }) => id));
    return {
      ...result,
      logs: result.logs.filter(({ id }) => visibleIds.has(id)),
    };
  }
  return result;
}
