import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { withRLS } from "@/db/createDrizzleClient";
import { assets, projects, shareLinks } from "@/db/schema";
import {
  createTRPCRouter,
  protectedProcedure,
  rateLimitedProcedure,
} from "@/lib/trpc/init";
import {
  createShareLinkSchema,
  listShareLinksSchema,
  revokeShareLinkSchema,
  SHARE_LINK_PAGE_SIZE,
} from "../schemas";
import {
  createShareToken,
  hashSharePassword,
  hashShareToken,
} from "./security";

const metadata = {
  id: shareLinks.id,
  createdAt: shareLinks.createdAt,
  expiresAt: shareLinks.expiresAt,
  revokedAt: shareLinks.revokedAt,
  viewCount: shareLinks.viewCount,
  maxViews: shareLinks.maxViews,
};

function requireTeam(role: string) {
  if (role !== "owner" && role !== "admin" && role !== "member") {
    throw new TRPCError({ code: "FORBIDDEN" });
  }
}

function safeError(error: unknown): never {
  if (error instanceof TRPCError) throw error;
  throw new TRPCError({
    code: "INTERNAL_SERVER_ERROR",
    message: "Share links are temporarily unavailable. Try again.",
  });
}

/** Team-only management using the authenticated role's column grants. */
export const shareLinksRouter = createTRPCRouter({
  listLinks: protectedProcedure
    .input(listShareLinksSchema)
    .query(async ({ ctx, input }) => {
      requireTeam(ctx.role);

      return withRLS(ctx, (tx) =>
        tx
          .select(metadata)
          .from(shareLinks)
          .where(
            and(
              eq(shareLinks.orgId, ctx.orgId),
              eq(shareLinks.entityType, input.entityType),
              eq(shareLinks.entityId, input.entityId),
            ),
          )
          .orderBy(desc(shareLinks.createdAt), desc(shareLinks.id))
          .limit(SHARE_LINK_PAGE_SIZE + 1)
          .offset(input.offset ?? 0),
      ).catch(safeError);
    }),

  createLink: rateLimitedProcedure
    .input(createShareLinkSchema)
    .mutation(async ({ ctx, input }) => {
      requireTeam(ctx.role);

      try {
        const token = createShareToken();
        const passwordHash = input.password
          ? await hashSharePassword(input.password)
          : null;

        return await withRLS(ctx, async (tx) => {
          const target =
            input.entityType === "project"
              ? await tx.query.projects.findFirst({
                  columns: { id: true },
                  where: and(
                    eq(projects.id, input.entityId),
                    eq(projects.orgId, ctx.orgId),
                  ),
                })
              : await tx.query.assets.findFirst({
                  columns: { id: true },
                  where: and(
                    eq(assets.id, input.entityId),
                    eq(assets.orgId, ctx.orgId),
                    isNull(assets.deletedAt),
                  ),
                });

          if (!target)
            throw new TRPCError({
              code: "NOT_FOUND",
              message: "The share target is unavailable.",
            });

          // Drizzle's insert builder includes ungranted columns with DEFAULT values.
          const [created] = await tx.execute<{ id: string }>(sql`
            INSERT INTO ${shareLinks} (
              org_id, entity_type, entity_id, created_by, scope,
              token, token_hash, password_hash, expires_at, max_views
            )
            VALUES (
              ${ctx.orgId}, ${input.entityType}, ${target.id}, ${ctx.userId}, 'read_only',
              ${`hashed:${randomUUID()}`}, ${hashShareToken(token)}, ${passwordHash},
              ${input.expiresAt ?? null}, ${input.maxViews ?? null}
            )
            RETURNING id
          `);

          if (!created) throw new Error("Insert did not return a link ID.");
          return { id: created.id, token };
        });
      } catch (error) {
        return safeError(error);
      }
    }),

  revokeLink: rateLimitedProcedure
    .input(revokeShareLinkSchema)
    .mutation(async ({ ctx, input }) => {
      requireTeam(ctx.role);

      const [revoked] = await withRLS(ctx, (tx) =>
        tx
          .update(shareLinks)
          .set({
            revokedAt: sql`coalesce(${shareLinks.revokedAt}, clock_timestamp())`,
          })
          .where(
            and(eq(shareLinks.id, input.id), eq(shareLinks.orgId, ctx.orgId)),
          )
          .returning({ id: shareLinks.id }),
      ).catch(safeError);

      if (!revoked)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "The share link is unavailable.",
        });
      return revoked;
    }),
});
