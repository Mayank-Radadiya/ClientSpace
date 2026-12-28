// src/features/dashboard/server/router.ts
// Dashboard router - provides aggregated metrics, recent activity, and quick insights

import { z } from "zod";
import { count, desc, eq, gte, isNull, lt, sql, sum, and } from "drizzle-orm";
import { createTRPCRouter, protectedProcedure } from "@/lib/trpc/init";
import { withRLS } from "@/db/createDrizzleClient";
import { requireActivityTeam } from "@/lib/activity/visibility";
import { projects, invoices, assets, activityLogs } from "@/db/schema";

import { getUTCMonthStart, toCurrencyAmounts } from "@/lib/analytics-format";

export const dashboardRouter = createTRPCRouter({
  /**
   * Get aggregated metrics for dashboard overview
   * Returns: revenue, project stats, invoice stats, file counts
   */
  getMetrics: protectedProcedure.query(async ({ ctx }) => {
    return withRLS(ctx, async (tx) => {
      const now = new Date();
      const startOfMonth = getUTCMonthStart(now);
      const startOfNextMonth = getUTCMonthStart(now, 1);
      const liveAssets = and(
        eq(assets.orgId, ctx.orgId),
        isNull(assets.deletedAt),
      );

      // Parallel queries for performance
      const [
        revenueData,
        projectStats,
        invoiceStats,
        fileStats,
        monthlyFileCount,
      ] = await Promise.all([
        // 1. Revenue: Sum of paid invoices (current month)
        tx
          .select({
            currency: invoices.currency,
            amountCents: sum(invoices.amountCents),
          })
          .from(invoices)
          .where(
            and(
              eq(invoices.orgId, ctx.orgId),
              eq(invoices.status, "paid"),
              gte(invoices.paidAt, startOfMonth),
              lt(invoices.paidAt, startOfNextMonth),
            ),
          )
          .groupBy(invoices.currency),

        // 2. Project stats: total count + active count
        tx
          .select({
            total: sql<number>`COUNT(*)`,
            active: sql<number>`COUNT(*) FILTER (WHERE ${projects.status} IN ('not_started', 'in_progress', 'review'))`,
          })
          .from(projects)
          .where(eq(projects.orgId, ctx.orgId)),

        // 3. Invoice stats: pending count + pending amount
        tx
          .select({
            count: count(),
            currency: invoices.currency,
            amountCents: sum(invoices.amountCents),
          })
          .from(invoices)
          .where(
            and(
              eq(invoices.orgId, ctx.orgId),
              sql`${invoices.status} IN ('sent', 'overdue')`,
            ),
          )
          .groupBy(invoices.currency),

        // 4. Total file count
        tx.select({ count: count() }).from(assets).where(liveAssets),

        // 5. Files uploaded this month
        tx
          .select({ count: count() })
          .from(assets)
          .where(
            and(
              liveAssets,
              gte(assets.createdAt, startOfMonth),
              lt(assets.createdAt, startOfNextMonth),
            ),
          ),
      ]);

      return {
        revenue: {
          byCurrency: toCurrencyAmounts(revenueData),
          period: "current_month",
        },
        projects: {
          total: Number(projectStats[0]?.total ?? 0),
          active: Number(projectStats[0]?.active ?? 0),
        },
        invoices: {
          pendingCount: invoiceStats.reduce(
            (total, row) => total + row.count,
            0,
          ),
          pendingByCurrency: toCurrencyAmounts(invoiceStats),
        },
        files: {
          total: Number(fileStats[0]?.count ?? 0),
          thisMonth: Number(monthlyFileCount[0]?.count ?? 0),
        },
      };
    });
  }),

  /**
   * Get recent projects (top 5 by updatedAt)
   */
  getRecentProjects: protectedProcedure.query(async ({ ctx }) => {
    return withRLS(ctx, async (tx) => {
      const recentProjects = await tx.query.projects.findMany({
        where: eq(projects.orgId, ctx.orgId),
        orderBy: [desc(projects.updatedAt)],
        limit: 5,
        with: {
          client: {
            columns: {
              companyName: true,
              contactName: true,
            },
          },
        },
      });

      return recentProjects.map((p) => ({
        id: p.id,
        name: p.name,
        status: p.status,
        priority: p.priority,
        deadline: p.deadline,
        updatedAt: p.updatedAt,
        clientName: p.client?.companyName ?? p.client?.contactName ?? "Unknown",
      }));
    });
  }),

  /**
   * Get recent activity (last 10 events from activity logs)
   */
  getRecentActivity: protectedProcedure
    .input(
      z.object({
        limit: z.number().int().min(1).max(50).default(10),
      }),
    )
    .query(async ({ ctx, input }) => {
      requireActivityTeam(ctx.role);
      return withRLS(ctx, async (tx) => {
        // Manual join since activityLogs doesn't have relations defined in schema
        const activities = await tx
          .select({
            id: activityLogs.id,
            eventType: activityLogs.eventType,
            metadata: activityLogs.metadata,
            createdAt: activityLogs.createdAt,
            actorId: activityLogs.actorId,
            projectId: activityLogs.projectId,
          })
          .from(activityLogs)
          .where(eq(activityLogs.orgId, ctx.orgId))
          .orderBy(desc(activityLogs.createdAt))
          .limit(input.limit);

        return activities.map((activity) => ({
          id: activity.id,
          eventType: activity.eventType,
          metadata: activity.metadata,
          createdAt: activity.createdAt,
          actorId: activity.actorId,
          projectId: activity.projectId,
        }));
      });
    }),
});
