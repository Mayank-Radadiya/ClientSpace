import { z } from "zod";
import {
  createTRPCRouter,
  protectedProcedure,
  rateLimitedProcedure,
} from "@/lib/trpc/init";
import { TRPCError } from "@trpc/server";
import { getFileList, getFileVersionHistory } from "./queries";
import { createFileVersionInDb, deleteAsset } from "./mutations";
import { createClient } from "@/lib/supabase/server";
import { createFileVersionSchema } from "../schemas";
import { assets, folders, fileVersions } from "@/db/schema";
import { and, eq, isNull, asc } from "drizzle-orm";
import { createDrizzleClient, withRLS } from "@/db/createDrizzleClient";
import {
  createShortLivedSignedUrl,
  PROJECT_ASSET_TTL_SECONDS,
} from "@/lib/storage/private-documents";
import { findOrgProject } from "@/db/tenantReferences";
import { UploadValidationError } from "@/lib/storage/upload-keys";
import { attachmentFilename } from "@/features/share-links/server/security";

export const fileListInput = z.object({
  projectId: z.string().uuid("Invalid project ID"),
  folderId: z.string().uuid().optional().nullable(),
  cursor: z.string().uuid().optional(),
  limit: z.number().int().min(1).max(100).default(50),
});

export const filesRouter = createTRPCRouter({
  list: protectedProcedure
    .input(fileListInput)
    .query(async ({ ctx, input }) => {
      try {
        const items = await getFileList(
          ctx.orgId,
          ctx.userId,
          input.projectId,
          input.folderId ?? null,
          input.cursor,
          input.limit,
        );

        const hasMore = items.length > input.limit;
        const resultItems = hasMore ? items.slice(0, input.limit) : items;
        const nextCursor =
          hasMore && resultItems.length > 0
            ? resultItems[resultItems.length - 1]!.id
            : undefined;

        return {
          items: resultItems,
          nextCursor,
        };
      } catch {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to list files.",
        });
      }
    }),

  versions: protectedProcedure
    .input(z.object({ assetId: z.string().uuid("Invalid asset ID") }))
    .query(async ({ ctx, input }) => {
      try {
        return await getFileVersionHistory(
          ctx.orgId,
          ctx.userId,
          input.assetId,
        );
      } catch {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to fetch file versions.",
        });
      }
    }),

  create: rateLimitedProcedure
    .input(createFileVersionSchema)
    .mutation(async ({ ctx, input }) => {
      try {
        const result = await createFileVersionInDb(ctx, input);
        return result;
      } catch (error) {
        if (error instanceof UploadValidationError) {
          throw new TRPCError({ code: "BAD_REQUEST", message: error.message });
        }
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to create file version.",
        });
      }
    }),

  delete: rateLimitedProcedure
    .input(
      z.object({
        projectId: z.string().uuid("Invalid project ID"),
        assetId: z.string().uuid("Invalid asset ID"),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.role === "client") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Clients cannot delete files.",
        });
      }
      try {
        const deleted = await deleteAsset(ctx, input.projectId, input.assetId);
        if (!deleted)
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "File not found.",
          });
        return deleted;
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to delete file.",
        });
      }
    }),

  getFolders: protectedProcedure
    .input(
      z.object({
        projectId: z.string().uuid("Invalid project ID"),
        parentId: z.string().uuid().optional().nullable(),
        includeNested: z.boolean().optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      try {
        const db = await createDrizzleClient(ctx);
        const parentCondition = input.parentId
          ? eq(folders.parentId, input.parentId)
          : isNull(folders.parentId);

        return await db
          .select({
            id: folders.id,
            name: folders.name,
            parentId: folders.parentId,
            createdAt: folders.createdAt,
          })
          .from(folders)
          .where(
            and(
              eq(folders.projectId, input.projectId),
              eq(folders.orgId, ctx.orgId),
              input.includeNested ? undefined : parentCondition,
            ),
          )
          .orderBy(asc(folders.name));
      } catch {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to fetch folders.",
        });
      }
    }),

  /** Create a folder in a project visible to the current team member. */
  createFolder: rateLimitedProcedure
    .input(
      z.object({
        projectId: z.string().uuid(),
        parentId: z.string().uuid().nullable(),
        name: z.string().trim().min(1).max(100),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.role === "client") throw new TRPCError({ code: "FORBIDDEN" });
      return withRLS(ctx, async (tx) => {
        if (!(await findOrgProject(tx, ctx.orgId, input.projectId))) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Project not found.",
          });
        }
        if (input.parentId) {
          const parent = await tx.query.folders.findFirst({
            where: and(
              eq(folders.id, input.parentId),
              eq(folders.orgId, ctx.orgId),
              eq(folders.projectId, input.projectId),
            ),
            columns: { id: true },
          });
          if (!parent)
            throw new TRPCError({
              code: "NOT_FOUND",
              message: "Parent folder not found.",
            });
        }
        const [folder] = await tx
          .insert(folders)
          .values({ ...input, orgId: ctx.orgId })
          .returning();
        return folder;
      });
    }),

  getSignedDownloadUrl: protectedProcedure
    .input(
      z.object({
        storagePath: z.string().min(1, "Storage path is required").max(1024),
        fileName: z.string().max(255).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      try {
        const version = await withRLS(ctx, async (tx) => {
          const [row] = await tx
            .select({
              storagePath: fileVersions.storagePath,
              name: assets.name,
              type: assets.type,
            })
            .from(fileVersions)
            .innerJoin(assets, eq(fileVersions.assetId, assets.id))
            .where(
              and(
                eq(fileVersions.storagePath, input.storagePath),
                eq(fileVersions.orgId, ctx.orgId),
                eq(assets.orgId, ctx.orgId),
                isNull(assets.deletedAt),
              ),
            )
            .limit(1);
          return row;
        });
        if (!version)
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "File not found.",
          });

        const url = await createShortLivedSignedUrl(
          {
            bucket: "project-files",
            key: version.storagePath,
            expiresInSeconds: PROJECT_ASSET_TTL_SECONDS,
            download:
              version.type === "image/svg+xml" ||
              /\.svg$/i.test(version.storagePath)
                ? true
                : attachmentFilename(version.name),
          },
          await createClient(),
        );
        if (!url)
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Failed to generate download URL.",
          });
        return { url };
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to generate download URL.",
        });
      }
    }),
});
