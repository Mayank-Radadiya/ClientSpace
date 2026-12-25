// src/features/projects/server/milestonesRouter.ts
// tRPC router for all milestone CRUD operations used by the v4 project detail page.

import {
  createTRPCRouter,
  protectedProcedure,
  rateLimitedProcedure,
} from "@/lib/trpc/init";
import { TRPCError } from "@trpc/server";
import { withRLS, withSystemRLS } from "@/db/createDrizzleClient";
import { findOrgProject } from "@/db/tenantReferences";
import { milestones, orgMemberships } from "@/db/schema";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import {
  listMilestonesSchema,
  createMilestoneSchema,
  updateMilestoneStatusSchema,
  updateMilestoneSchema,
  updateSubTasksSchema,
  reorderMilestonesSchema,
  milestoneIdSchema,
} from "../schemas";
import { revalidateMilestonesCache } from "./cache";

function completionFields(status: "todo" | "in_progress" | "done") {
  const completed = status === "done";
  return {
    status,
    completed,
    completedAt: completed
      ? sql`coalesce(${milestones.completedAt}, now())`
      : null,
  };
}

// ── Router ────────────────────────────────────────────────────────────────────

export const milestonesRouter = createTRPCRouter({
  /** List all milestones for a project, ordered by `order` asc. */
  list: protectedProcedure
    .input(listMilestonesSchema)
    .query(async ({ ctx, input }) => {
      return withRLS(ctx, async (tx) =>
        tx
          .select()
          .from(milestones)
          .where(
            and(
              eq(milestones.orgId, ctx.orgId),
              eq(milestones.projectId, input.projectId),
            ),
          )
          .orderBy(asc(milestones.order)),
      );
    }),

  /** Create a new milestone. */
  create: rateLimitedProcedure
    .input(createMilestoneSchema)
    .mutation(async ({ ctx, input }) => {
      if (ctx.role === "client") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Clients cannot create milestones.",
        });
      }
      const created = await withRLS(ctx, async (tx) => {
        if (!(await findOrgProject(tx, ctx.orgId, input.projectId))) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Project not found.",
          });
        }
        const [created] = await tx
          .insert(milestones)
          .values({
            orgId: ctx.orgId,
            projectId: input.projectId,
            title: input.title,
            status: input.status,
            priority: input.priority,
            dueDate: input.dueDate ?? null,
            startDate: input.startDate ?? null,
            completed: input.status === "done",
            completedAt: input.status === "done" ? new Date() : null,
            subTasks: [],
            order: input.order,
          })
          .returning();
        return created;
      });
      revalidateMilestonesCache(ctx.orgId, input.projectId);
      return created;
    }),

  /** Update a milestone's status (and derived completed/completedAt). */
  updateStatus: rateLimitedProcedure
    .input(updateMilestoneStatusSchema)
    .mutation(async ({ ctx, input }) => {
      if (ctx.role === "client") {
        throw new TRPCError({ code: "FORBIDDEN" });
      }
      const updated = await withRLS(ctx, async (tx) => {
        const [updated] = await tx
          .update(milestones)
          .set(completionFields(input.status))
          .where(
            and(eq(milestones.id, input.id), eq(milestones.orgId, ctx.orgId)),
          )
          .returning();
        if (!updated) throw new TRPCError({ code: "NOT_FOUND" });
        return updated;
      });
      revalidateMilestonesCache(ctx.orgId, updated.projectId);
      return updated;
    }),

  /** Update milestone fields (title, description, priority, dates, assignee). */
  update: rateLimitedProcedure
    .input(updateMilestoneSchema)
    .mutation(async ({ ctx, input }) => {
      if (ctx.role === "client") {
        throw new TRPCError({ code: "FORBIDDEN" });
      }
      const { id, status, ...fields } = input;
      if (fields.assigneeId) {
        const assigneeId = fields.assigneeId;
        const milestone = await withRLS(ctx, (tx) =>
          tx.query.milestones.findFirst({
            where: and(eq(milestones.id, id), eq(milestones.orgId, ctx.orgId)),
            columns: { id: true },
          }),
        );
        if (!milestone) throw new TRPCError({ code: "NOT_FOUND" });

        // Membership RLS only exposes the caller's own row.
        const assignee = await withSystemRLS((tx) =>
          tx.query.orgMemberships.findFirst({
            where: and(
              eq(orgMemberships.orgId, ctx.orgId),
              eq(orgMemberships.userId, assigneeId),
              inArray(orgMemberships.role, ["owner", "admin", "member"]),
            ),
            columns: { userId: true },
          }),
        );
        if (!assignee) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Assignee must be a team member of this organization.",
          });
        }
      }

      const updated = await withRLS(ctx, async (tx) => {
        const [updated] = await tx
          .update(milestones)
          .set({ ...fields, ...(status ? completionFields(status) : {}) })
          .where(and(eq(milestones.id, id), eq(milestones.orgId, ctx.orgId)))
          .returning();
        if (!updated) throw new TRPCError({ code: "NOT_FOUND" });
        return updated;
      });
      revalidateMilestonesCache(ctx.orgId, updated.projectId);
      return updated;
    }),

  /** Replace the sub-tasks array on a milestone. */
  updateSubTasks: rateLimitedProcedure
    .input(updateSubTasksSchema)
    .mutation(async ({ ctx, input }) => {
      if (ctx.role === "client") {
        throw new TRPCError({ code: "FORBIDDEN" });
      }
      const updated = await withRLS(ctx, async (tx) => {
        const [updated] = await tx
          .update(milestones)
          .set({ subTasks: input.subTasks })
          .where(
            and(eq(milestones.id, input.id), eq(milestones.orgId, ctx.orgId)),
          )
          .returning();
        if (!updated) throw new TRPCError({ code: "NOT_FOUND" });
        return updated;
      });
      revalidateMilestonesCache(ctx.orgId, updated.projectId);
      return updated;
    }),

  /** Bulk reorder milestones (updates order + status for each). */
  reorder: rateLimitedProcedure
    .input(reorderMilestonesSchema)
    .mutation(async ({ ctx, input }) => {
      if (ctx.role === "client") {
        throw new TRPCError({ code: "FORBIDDEN" });
      }
      await withRLS(ctx, async (tx) => {
        await Promise.all(
          input.items.map((item) =>
            tx
              .update(milestones)
              .set({ order: item.order, ...completionFields(item.status) })
              .where(
                and(
                  eq(milestones.id, item.id),
                  eq(milestones.orgId, ctx.orgId),
                  eq(milestones.projectId, input.projectId),
                ),
              ),
          ),
        );
      });
      revalidateMilestonesCache(ctx.orgId, input.projectId);
    }),

  /** Delete a milestone. */
  delete: rateLimitedProcedure
    .input(milestoneIdSchema)
    .mutation(async ({ ctx, input }) => {
      if (ctx.role === "client") {
        throw new TRPCError({ code: "FORBIDDEN" });
      }
      const [deleted] = await withRLS(ctx, (tx) =>
        tx
          .delete(milestones)
          .where(
            and(eq(milestones.id, input.id), eq(milestones.orgId, ctx.orgId)),
          )
          .returning({ projectId: milestones.projectId }),
      );
      if (!deleted) throw new TRPCError({ code: "NOT_FOUND" });
      revalidateMilestonesCache(ctx.orgId, deleted.projectId);
    }),
});
