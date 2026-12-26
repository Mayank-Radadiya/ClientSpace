import { TRPCError } from "@trpc/server";
import { z } from "zod";
import {
  createTRPCRouter,
  protectedProcedure,
  rateLimitedProcedure,
} from "@/lib/trpc/init";
import { getPulseSummary } from "./pulse-summary";
import { isSurveyTeamRole, sendSurveyForProject } from "./send-survey";

export const csatRouter = createTRPCRouter({
  getPulseSummary: protectedProcedure
    .input(
      z
        .object({
          page: z.number().int().min(1).max(1000).default(1),
          pageSize: z.number().int().min(1).max(50).default(10),
          workspace: z.object({ orgId: z.uuid(), userId: z.uuid() }).optional(),
        })
        .default({ page: 1, pageSize: 10 }),
    )
    .query(({ ctx, input }) => {
      const { workspace } = input;
      if (
        !isSurveyTeamRole(ctx.role) ||
        (workspace &&
          (workspace.orgId !== ctx.orgId || workspace.userId !== ctx.userId))
      )
        throw new TRPCError({ code: "FORBIDDEN" });
      return getPulseSummary(ctx, input);
    }),
  sendSurveyForProject: rateLimitedProcedure
    .input(z.object({ projectId: z.uuid() }))
    .mutation(({ ctx, input }) => sendSurveyForProject(ctx, input.projectId)),
});
