import { TRPCError } from "@trpc/server";
import { createTRPCRouter } from "@/lib/trpc/init";
import { clientProcedure } from "./access";
import { getPortalAttention } from "./attention";
import { getPortalTimeline, timelineInput } from "./timeline";

export const portalHubRouter = createTRPCRouter({
  attention: clientProcedure.query(({ ctx }) => getPortalAttention(ctx)),
  timeline: clientProcedure
    .input(timelineInput)
    .query(async ({ ctx, input }) => {
      try {
        return await getPortalTimeline(ctx, input.page);
      } catch (error) {
        if (error instanceof TRPCError && error.code === "FORBIDDEN")
          throw error;
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "The milestone timeline could not be loaded. Try again.",
        });
      }
    }),
});
