import { getActiveOrgRole } from "@/db/tenantReferences";
import { createDrizzleClient, withRLS } from "@/db/createDrizzleClient";
import { redis } from "@/lib/redis";
import { and, eq, count, sum, sql } from "drizzle-orm";
import { clients, invoices, projects } from "@/db/schema";

/**
 * Cached query for dashboard stats aggregates.
 * Uses Upstash Redis with a 60s TTL.
 */
export async function getDashboardStatsCached(orgId: string, userId: string) {
  const ctx = { orgId, userId };
  const activeProject = sql`${projects.status} != 'archived'`;
  const access = await withRLS(ctx, async (tx) => {
    const role = await getActiveOrgRole(tx, ctx);
    if (!role) return null;
    if (role === "owner" || role === "admin") return { role };

    // RLS resolves client visibility and team assignments before a cache hit.
    const [scope] = await tx
      .select({
        projectScope: sql<string>`encode(sha256(convert_to(coalesce(
          string_agg(${projects.id}::text, ',' ORDER BY ${projects.id}), ''
        ), 'UTF8')), 'hex')`,
        activeProjects:
          sql<number>`count(*) FILTER (WHERE ${activeProject})`.mapWith(Number),
      })
      .from(projects)
      .where(eq(projects.orgId, orgId));
    return { role, scope: scope! };
  });
  if (!access) {
    return {
      revenueTotalCents: 0,
      outstandingCents: 0,
      activeProjects: 0,
      activeClients: 0,
    };
  }
  const scope = access.scope;
  const scopeSuffix = scope
    ? `:${scope.projectScope}:${scope.activeProjects}`
    : "";
  const cacheKey = `analytics:${orgId}:${userId}:${access.role}:dashboard_stats${scopeSuffix}`;

  if (redis) {
    try {
      const cached = await redis.get(cacheKey);
      if (cached) {
        return typeof cached === "string" ? JSON.parse(cached) : cached;
      }
    } catch (e) {
      console.error(
        "[getDashboardStatsCached] Redis read failed, falling back to DB:",
        e,
      );
    }
  }

  try {
    const db = await createDrizzleClient({ orgId, userId });
    const [revenueRows, outstandingRows, projectsRows, clientsRows] =
      await Promise.all([
        db
          .select({ value: sum(invoices.amountCents) })
          .from(invoices)
          .where(and(eq(invoices.orgId, orgId), eq(invoices.status, "paid"))),
        db
          .select({ value: sum(invoices.amountCents) })
          .from(invoices)
          .where(
            and(
              eq(invoices.orgId, orgId),
              sql`${invoices.status} IN ('draft', 'sent')`,
            ),
          ),
        scope
          ? [{ value: scope.activeProjects }]
          : db
              .select({ value: count() })
              .from(projects)
              .where(and(eq(projects.orgId, orgId), activeProject)),
        db
          .select({ value: count() })
          .from(clients)
          .where(and(eq(clients.orgId, orgId), eq(clients.status, "active"))),
      ]);

    const stats = {
      revenueTotalCents: Number(revenueRows[0]?.value ?? 0),
      outstandingCents: Number(outstandingRows[0]?.value ?? 0),
      activeProjects: Number(projectsRows[0]?.value ?? 0),
      activeClients: Number(clientsRows[0]?.value ?? 0),
    };

    if (redis) {
      try {
        await redis.set(cacheKey, JSON.stringify(stats), { ex: 60 });
      } catch (e) {
        console.error("[getDashboardStatsCached] Redis write failed:", e);
      }
    }

    return stats;
  } catch (error) {
    console.error("[getDashboardStatsCached] Database read failed:", error);
    throw new Error("Failed to fetch dashboard stats.");
  }
}

/**
 * Cached query for revenue monthly chart aggregates.
 * Uses Upstash Redis with a 60s TTL.
 */
export async function getRevenueChartCached(orgId: string, userId: string) {
  const ctx = { orgId, userId };
  const role = await withRLS(ctx, (tx) => getActiveOrgRole(tx, ctx));
  if (!role) return [];
  const cacheKey = `analytics:${orgId}:${userId}:${role}:revenue_chart`;

  if (redis) {
    try {
      const cached = await redis.get(cacheKey);
      if (cached) {
        return typeof cached === "string" ? JSON.parse(cached) : cached;
      }
    } catch (e) {
      console.error("[getRevenueChartCached] Redis read failed, falling back to DB:", e);
    }
  }

  try {
    const db = await createDrizzleClient({ orgId, userId });
    const monthTrunc = sql`DATE_TRUNC('month', ${invoices.paidAt})`;

    const rows = await db
      .select({
        month: sql<string>`TO_CHAR(${monthTrunc}, 'Mon YYYY')`,
        monthKey: sql<string>`TO_CHAR(${monthTrunc}, 'YYYY-MM')`,
        amountCents: sum(invoices.amountCents),
      })
      .from(invoices)
      .where(
        and(
          eq(invoices.orgId, orgId),
          eq(invoices.status, "paid"),
          sql`${invoices.paidAt} >= NOW() - INTERVAL '12 months'`
        )
      )
      .groupBy(monthTrunc)
      .orderBy(monthTrunc);

    const chartData = rows.map((row) => ({
      month: row.month,
      monthKey: row.monthKey,
      amountCents: Number(row.amountCents ?? 0),
    }));

    if (redis) {
      try {
        await redis.set(cacheKey, JSON.stringify(chartData), { ex: 60 });
      } catch (e) {
        console.error("[getRevenueChartCached] Redis write failed:", e);
      }
    }

    return chartData;
  } catch (error) {
    console.error("[getRevenueChartCached] Database read failed:", error);
    throw new Error("Failed to fetch revenue chart.");
  }
}
