import { TRPCError } from "@trpc/server";
import { recurringInvoiceSchedules as schedules } from "@/db/schema";
import { inngest } from "@/inngest/client";
import { createTRPCRouter, protectedProcedure } from "@/lib/trpc/init";
import {
  createScheduleInput,
  paginationInput,
  runScheduleInput,
  scheduleIdInput,
  targetsInput,
  toggleScheduleInput,
  updateScheduleInput,
} from "../schemas";
import { canManageRecurringInvoices, withRecurringManager } from "./access";
import { occurrenceEvent } from "./invoice-occurrence";
import { enforceRecurringMutationLimit } from "./mutation-limit";
import { listReminderHistory } from "./reminders";
import {
  checkScheduleTargets,
  listSchedules,
  listTargets,
  readScheduleLines,
  previewSchedule,
  requireSchedule,
  scheduleValues,
  scheduleWhere,
} from "./schedules";

const recurringMutation = protectedProcedure.use(async ({ ctx, next }) => {
  if (!(await canManageRecurringInvoices(ctx))) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message:
        "Only workspace owners and admins can manage recurring invoices.",
    });
  }
  await enforceRecurringMutationLimit(ctx.userId);
  return next();
});

export const recurringInvoicesRouter = createTRPCRouter({
  listSchedules: protectedProcedure
    .input(paginationInput)
    .query(({ ctx, input }) =>
      withRecurringManager(ctx, input.scope, (tx) =>
        listSchedules(tx, ctx.orgId, input.page),
      ),
    ),
  listReminderHistory: protectedProcedure
    .input(paginationInput)
    .query(({ ctx, input }) =>
      withRecurringManager(ctx, input.scope, (tx) =>
        listReminderHistory(tx, ctx.orgId, input.page),
      ),
    ),
  listTargets: protectedProcedure
    .input(targetsInput)
    .query(({ ctx, input }) =>
      withRecurringManager(ctx, input.scope, (tx) =>
        listTargets(tx, ctx.orgId, input),
      ),
    ),
  createSchedule: recurringMutation
    .input(createScheduleInput)
    .mutation(({ ctx, input }) =>
      withRecurringManager(ctx, input.scope, async (tx) => {
        await checkScheduleTargets(tx, ctx.orgId, input);
        const [created] = await tx
          .insert(schedules)
          .values({
            ...scheduleValues(input),
            orgId: ctx.orgId,
            createdBy: ctx.userId,
          })
          .returning({ id: schedules.id });
        return requireSchedule(created);
      }),
    ),
  updateSchedule: recurringMutation
    .input(updateScheduleInput)
    .mutation(({ ctx, input }) =>
      withRecurringManager(ctx, input.scope, async (tx) => {
        const where = scheduleWhere(ctx.orgId, input.id);
        const [current] = await tx
          .select({
            lastRunAt: schedules.lastRunAt,
            nextRunAt: schedules.nextRunAt,
            cadence: schedules.cadence,
            lineItemsJson: schedules.lineItemsJson,
          })
          .from(schedules)
          .where(where)
          .for("update");
        const { lastRunAt, nextRunAt, cadence, lineItemsJson } =
          requireSchedule(current);
        const sameDate = nextRunAt.getTime() === Date.parse(input.nextRunAt);
        const anchor =
          sameDate && cadence === input.cadence
            ? readScheduleLines(lineItemsJson).anchor
            : undefined;
        const values = scheduleValues(input, anchor);
        if (lastRunAt && !sameDate && values.nextRunAt <= lastRunAt) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "Choose a next run after the last invoice was created.",
          });
        }
        await checkScheduleTargets(tx, ctx.orgId, input);
        const [updated] = await tx
          .update(schedules)
          .set(values)
          .where(where)
          .returning({ id: schedules.id, title: schedules.title });
        return requireSchedule(updated);
      }),
    ),
  toggleActive: recurringMutation
    .input(toggleScheduleInput)
    .mutation(({ ctx, input }) =>
      withRecurringManager(ctx, input.scope, async (tx) => {
        const [updated] = await tx
          .update(schedules)
          .set({ active: input.active, updatedAt: new Date() })
          .where(scheduleWhere(ctx.orgId, input.id))
          .returning({ id: schedules.id, active: schedules.active });
        return requireSchedule(updated);
      }),
    ),
  deleteSchedule: recurringMutation
    .input(scheduleIdInput)
    .mutation(({ ctx, input }) =>
      withRecurringManager(ctx, input.scope, async (tx) => {
        const [deleted] = await tx
          .delete(schedules)
          .where(scheduleWhere(ctx.orgId, input.id))
          .returning({ id: schedules.id });
        return requireSchedule(deleted);
      }),
    ),
  runNow: recurringMutation
    .input(runScheduleInput)
    .mutation(async ({ ctx, input }) => {
      const preview = await withRecurringManager(
        ctx,
        input.scope,
        async (tx) => {
          const [row] = await tx
            .select()
            .from(schedules)
            .where(scheduleWhere(ctx.orgId, input.id));
          const schedule = requireSchedule(row);
          if (schedule.nextRunAt.getTime() !== Date.parse(input.nextRunAt)) {
            throw new TRPCError({
              code: "CONFLICT",
              message:
                "The next run changed. Refresh the schedule and try again.",
            });
          }
          return previewSchedule(schedule, new Date());
        },
      );

      if (input.preview) return { ...preview, queued: false };
      if (!preview.canRun) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "Only active schedules that are due can run now.",
        });
      }
      try {
        await inngest.send(
          occurrenceEvent({
            orgId: ctx.orgId,
            scheduleId: input.id,
            nextRunAt: new Date(input.nextRunAt).toISOString(),
          }),
        );
      } catch (error) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Could not queue the invoice. Try again.",
          cause: error,
        });
      }
      return { ...preview, queued: true };
    }),
});
