import { getActiveOrgRole } from "@/db/tenantReferences";
import { withRLS } from "@/db/createDrizzleClient";
import { redis } from "@/lib/redis";
import { and, eq, count, gte, lt, sum, sql } from "drizzle-orm";
import { clients, invoices, projects } from "@/db/schema";
import { getUTCMonthStart, toCurrencyAmounts } from "@/lib/analytics-format";

async function withAnalyticsCache<T>(
  key: string | null,
  read: () => Promise<T>,
): Promise<T> {
  if (!key) return read();

  try {
    const cached = await redis.get<T | string>(key);
    if (cached != null) {
      return typeof cached === "string" ? (JSON.parse(cached) as T) : cached;
    }
  } catch (error) {
    console.error("[analytics] Redis read failed:", error);
  }

  const result = await read();
  try {
    await redis.set(key, JSON.stringify(result), { ex: 60 });
  } catch (error) {
    console.error("[analytics] Redis write failed:", error);
  }
  return result;
}

/** Read the current project count and cache dashboard totals for team roles. */
export async function getDashboardStatsCached(orgId: string, userId: string) {
  const ctx = { orgId, userId };

  try {
    const access = await withRLS(ctx, async (tx) => {
      const role = await getActiveOrgRole(tx, ctx);
      if (!role) return null;

      const [row] = await tx
        .select({ value: count() })
        .from(projects)
        .where(
          and(eq(projects.orgId, orgId), sql`${projects.status} != 'archived'`),
        );
      return { role, activeProjects: row?.value ?? 0 };
    });

    if (!access) {
      return {
        revenueByCurrency: [],
        outstandingByCurrency: [],
        activeProjects: 0,
        activeClients: 0,
      };
    }

    // Client invoice access can change independently of role and project access.
    const cacheKey =
      access.role === "client"
        ? null
        : `analytics:${orgId}:${userId}:${access.role}:dashboard_totals_by_currency`;

    const totals = await withAnalyticsCache(cacheKey, () =>
      withRLS(ctx, async (tx) => {
        const [revenueRows, outstandingRows, clientsRows] = await Promise.all([
          tx
            .select({
              currency: invoices.currency,
              amountCents: sum(invoices.amountCents),
            })
            .from(invoices)
            .where(and(eq(invoices.orgId, orgId), eq(invoices.status, "paid")))
            .groupBy(invoices.currency),
          tx
            .select({
              currency: invoices.currency,
              amountCents: sum(invoices.amountCents),
            })
            .from(invoices)
            .where(
              and(
                eq(invoices.orgId, orgId),
                sql`${invoices.status} IN ('draft', 'sent')`,
              ),
            )
            .groupBy(invoices.currency),
          tx
            .select({ value: count() })
            .from(clients)
            .where(and(eq(clients.orgId, orgId), eq(clients.status, "active"))),
        ]);

        return {
          revenueByCurrency: toCurrencyAmounts(revenueRows),
          outstandingByCurrency: toCurrencyAmounts(outstandingRows),
          activeClients: clientsRows[0]?.value ?? 0,
        };
      }),
    );
    return { ...totals, activeProjects: access.activeProjects };
  } catch (error) {
    console.error("[getDashboardStatsCached] Database read failed:", error);
    throw new Error("Failed to fetch dashboard stats.");
  }
}

/** Read monthly revenue under current client access or the team's 60s cache. */
export async function getRevenueChartCached(orgId: string, userId: string) {
  const ctx = { orgId, userId };

  try {
    const role = await withRLS(ctx, (tx) => getActiveOrgRole(tx, ctx));
    if (!role) return [];
    const now = new Date();
    const monthKey = now.toISOString().slice(0, 7);
    const cacheKey =
      role === "client"
        ? null
        : `analytics:${orgId}:${userId}:${role}:revenue_chart_by_currency:${monthKey}`;

    return await withAnalyticsCache(cacheKey, () =>
      withRLS(ctx, async (tx) => {
        const monthTrunc = sql`DATE_TRUNC('month', ${invoices.paidAt} AT TIME ZONE 'UTC')`;
        const rows = await tx
          .select({
            month: sql<string>`TO_CHAR(${monthTrunc}, 'Mon YYYY')`,
            monthKey: sql<string>`TO_CHAR(${monthTrunc}, 'YYYY-MM')`,
            currency: invoices.currency,
            amountCents: sum(invoices.amountCents),
          })
          .from(invoices)
          .where(
            and(
              eq(invoices.orgId, orgId),
              eq(invoices.status, "paid"),
              gte(invoices.paidAt, getUTCMonthStart(now, -11)),
              lt(invoices.paidAt, getUTCMonthStart(now, 1)),
            ),
          )
          .groupBy(monthTrunc, invoices.currency)
          .orderBy(monthTrunc, sql`${invoices.currency}::text`);

        return rows.map((row) => ({
          month: row.month,
          monthKey: row.monthKey,
          currency: row.currency,
          amountCents: Number(row.amountCents ?? 0),
        }));
      }),
    );
  } catch (error) {
    console.error("[getRevenueChartCached] Database read failed:", error);
    throw new Error("Failed to fetch revenue chart.");
  }
}
