import { and, eq, isNull } from "drizzle-orm";
import { assets, fileVersions } from "@/db/schema";
import { withRLS } from "@/db/createDrizzleClient";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { createTRPCRouter, protectedProcedure } from "@/lib/trpc/init";
import { fileListInput, filesRouter } from "./filesRouter";

export const fileRouter = createTRPCRouter({
  list: protectedProcedure
    .input(fileListInput)
    .query(({ ctx, input }) => filesRouter.createCaller(ctx).list(input)),

  getAssets: protectedProcedure
    .input(fileListInput)
    .query(async ({ ctx, input }) => {
      const caller = filesRouter.createCaller(ctx);
      const result = await caller.list(input);
      return result.items; // old router returns array directly
    }),

  getVersionHistory: protectedProcedure
    .input(z.object({ assetId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const caller = filesRouter.createCaller(ctx);
      return caller.versions({ assetId: input.assetId });
    }),

  getFolders: protectedProcedure
    .input(
      z.object({
        projectId: z.string().uuid(),
        parentId: z.string().uuid().optional().nullable(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const caller = filesRouter.createCaller(ctx);
      return caller.getFolders(input);
    }),

  getSignedDownloadUrl: protectedProcedure
    .input(
      z.object({
        storagePath: z.string().min(1),
        fileName: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const caller = filesRouter.createCaller(ctx);
      return caller.getSignedDownloadUrl(input);
    }),

  getAssetById: protectedProcedure
    .input(z.object({ assetId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const [asset] = await withRLS(ctx, (tx) =>
        tx
          .select({
            id: assets.id,
            name: assets.name,
            projectId: assets.projectId,
            approvalStatus: assets.approvalStatus,
            type: assets.type,
            updatedAt: assets.updatedAt,
            storagePath: fileVersions.storagePath,
          })
          .from(assets)
          .leftJoin(
            fileVersions,
            and(
              eq(fileVersions.id, assets.currentVersionId),
              eq(fileVersions.assetId, assets.id),
              eq(fileVersions.orgId, assets.orgId),
            ),
          )
          .where(
            and(
              eq(assets.id, input.assetId),
              eq(assets.orgId, ctx.orgId),
              isNull(assets.deletedAt),
            ),
          )
          .limit(1),
      );
      if (!asset)
        throw new TRPCError({ code: "NOT_FOUND", message: "Asset not found." });
      return asset;
    }),

  deleteAsset: protectedProcedure
    .input(
      z.object({
        assetId: z.string().uuid(),
        projectId: z.string().uuid(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const caller = filesRouter.createCaller(ctx);
      return caller.delete({
        projectId: input.projectId,
        assetId: input.assetId,
      });
    }),
});
