import { z } from "zod";
import { createTRPCRouter, protectedProcedure } from "@/lib/trpc/init";
import { projectSchema } from "../schemas";
import { getProjectCounts } from "./queries";
import { projectsRouter } from "./projectsRouter";
import { projectListInput } from "./projectPagination";
import { withRLS } from "@/db/createDrizzleClient";
import { clients } from "@/db/schema";
import { eq } from "drizzle-orm";

export const projectRouter = createTRPCRouter({
  create: protectedProcedure
    .input(projectSchema)
    .mutation(async ({ ctx, input }) => {
      const caller = projectsRouter.createCaller(ctx);
      return caller.create(input);
    }),

  getAll: protectedProcedure
    .input(projectListInput)
    .query(async ({ ctx, input }) => {
      const caller = projectsRouter.createCaller(ctx);
      const result = await caller.list(input);
      return {
        projects: result.items,
        nextCursor: result.nextCursor,
      };
    }),

  getBootstrap: protectedProcedure
    .input(projectListInput)
    .query(async ({ ctx, input }) => {
      const caller = projectsRouter.createCaller(ctx);
      const [orgClients, firstPage, counts] = await Promise.all([
        withRLS(ctx, async (tx) =>
          tx
            .select({
              id: clients.id,
              companyName: clients.companyName,
              email: clients.email,
            })
            .from(clients)
            .where(eq(clients.orgId, ctx.orgId)),
        ),
        caller.list(input),
        getProjectCounts(ctx),
      ]);

      return {
        clients: orgClients,
        counts,
        firstPage: {
          projects: firstPage.items,
          nextCursor: firstPage.nextCursor,
        },
      };
    }),

  getById: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const caller = projectsRouter.createCaller(ctx);
      return caller.byId({ id: input.id });
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const caller = projectsRouter.createCaller(ctx);
      return caller.delete({ id: input.id });
    }),
});
