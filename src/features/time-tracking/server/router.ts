import { revalidateTag } from "next/cache";
import {
  createTRPCRouter,
  protectedProcedure,
  rateLimitedProcedure,
} from "@/lib/trpc/init";
import {
  budgetInput,
  convertInput,
  entryIdInput,
  listEntriesInput,
  listProjectsInput,
  logEntryInput,
  getProjectBurnInput,
  updateEntryInput,
} from "../schemas";
import {
  requireTimeActor,
  requireTimeManager,
  verifyTimeQueryScope,
  withTimeTransaction,
} from "./access";
import { convertTimeEntries } from "./billing";
import {
  deleteTimeEntry,
  logTimeEntry,
  setTimeBudget,
  updateTimeEntry,
} from "./entries";
import {
  getTimeProjectBurn,
  listTimeEntries,
  listTimeProjects,
} from "./queries";

const asTimeActor = protectedProcedure.use(({ ctx, next }) =>
  next({ ctx: requireTimeActor(ctx) }),
);
const timeMutation = rateLimitedProcedure.use(({ ctx, next }) =>
  next({ ctx: requireTimeActor(ctx) }),
);
const managerMutation = timeMutation.use(({ ctx, next }) => {
  requireTimeManager(ctx);
  return next();
});

export const timeTrackingRouter = createTRPCRouter({
  listProjects: asTimeActor.input(listProjectsInput).query(({ ctx, input }) => {
    verifyTimeQueryScope(ctx, input.scope);
    return withTimeTransaction(ctx, (tx) => listTimeProjects(tx, ctx, input));
  }),
  listEntries: asTimeActor.input(listEntriesInput).query(({ ctx, input }) => {
    verifyTimeQueryScope(ctx, input.scope);
    return withTimeTransaction(ctx, (tx) => listTimeEntries(tx, ctx, input));
  }),
  getProjectBurn: asTimeActor
    .input(getProjectBurnInput)
    .query(({ ctx, input }) => {
      verifyTimeQueryScope(ctx, input.scope);
      return withTimeTransaction(ctx, (tx) =>
        getTimeProjectBurn(tx, ctx, input.projectId),
      );
    }),
  logEntry: timeMutation
    .input(logEntryInput)
    .mutation(({ ctx, input }) =>
      withTimeTransaction(ctx, (tx) => logTimeEntry(tx, ctx, input)),
    ),
  updateEntry: timeMutation
    .input(updateEntryInput)
    .mutation(({ ctx, input }) =>
      withTimeTransaction(ctx, (tx) => updateTimeEntry(tx, ctx, input)),
    ),
  deleteEntry: timeMutation
    .input(entryIdInput)
    .mutation(({ ctx, input }) =>
      withTimeTransaction(ctx, (tx) => deleteTimeEntry(tx, ctx, input.id)),
    ),
  updateBudget: managerMutation
    .input(budgetInput)
    .mutation(({ ctx, input }) =>
      withTimeTransaction(ctx, (tx) => setTimeBudget(tx, ctx, input)),
    ),
  convertToInvoice: managerMutation
    .input(convertInput)
    .mutation(async ({ ctx, input }) => {
      const invoice = await withTimeTransaction(ctx, (tx) =>
        convertTimeEntries(tx, ctx, input),
      );
      try {
        revalidateTag(`org-${ctx.orgId}-invoices`, "max");
      } catch {
        console.error(
          "Could not refresh the invoice list after converting time.",
        );
      }
      return invoice;
    }),
});
