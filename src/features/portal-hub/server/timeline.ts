import { and, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { milestones, projects } from "@/db/schema";
import type { TRPCContext } from "@/lib/trpc/init";
import { ownedProject, withPortalClient } from "./access";

const pageSize = 25;
const maxPage = 1000;

export const timelineInput = z.object({
  page: z.number().int().min(1).max(maxPage),
});

/** Read paged milestone metadata from the client's non-archived projects. */
export function getPortalTimeline(ctx: TRPCContext, page: number) {
  return withPortalClient(ctx, async (tx, viewer) => {
    const rows = await tx
      .select({
        id: milestones.id,
        projectId: projects.id,
        projectName: projects.name,
        title: milestones.title,
        // Older records can have completed set even when status still says todo.
        status: sql<
          typeof milestones.$inferSelect.status
        >`case when ${milestones.completed}
          then 'done' else ${milestones.status} end`,
        startDate: milestones.startDate,
        dueDate: milestones.dueDate,
        completedAt: milestones.completedAt,
      })
      .from(milestones)
      .innerJoin(projects, ownedProject(viewer, milestones))
      .where(
        and(
          eq(milestones.orgId, viewer.orgId),
          ne(projects.status, "archived"),
        ),
      )
      .orderBy(projects.name, projects.id, milestones.order, milestones.id)
      .offset((page - 1) * pageSize)
      .limit(pageSize + 1);

    return {
      items: rows.slice(0, pageSize),
      hasMore: page < maxPage && rows.length > pageSize,
    };
  });
}

export type TimelineData = Awaited<ReturnType<typeof getPortalTimeline>>;
