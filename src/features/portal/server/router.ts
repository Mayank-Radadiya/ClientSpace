import { z } from "zod";
import { TRPCError } from "@trpc/server";
import {
  and,
  asc,
  desc,
  eq,
  exists,
  inArray,
  isNull,
  ne,
  sql,
} from "drizzle-orm";
import {
  createTRPCRouter,
  protectedProcedure,
  rateLimitedProcedure,
} from "@/lib/trpc/init";
import { withRLS } from "@/db/createDrizzleClient";
import { CLIENT_VISIBLE_ACTIVITY_EVENTS } from "@/lib/activity/visibility";
import { createClient } from "@/lib/supabase/server";
import { pool } from "@/db/pool";
import { revalidateTag } from "next/cache";
import type { CommentMetadata } from "@/features/comments/types";
import {
  activityLogs,
  assets,
  fileVersions,
  folders,
  invoices,
  organizations,
  projects,
} from "@/db/schema";
import { scheduleWebhookEvents } from "@/features/webhooks/server/events";
import { createInvoicePaymentIntent } from "./payments";

import {
  createShortLivedSignedUrl,
  PROJECT_ASSET_TTL_SECONDS,
} from "@/lib/storage/private-documents";

async function getSignedProjectAssetUrl(key: string): Promise<string | null> {
  try {
    return await createShortLivedSignedUrl(
      {
        bucket: "project-files",
        key,
        expiresInSeconds: PROJECT_ASSET_TTL_SECONDS,
      },
      await createClient(),
    );
  } catch {
    return null;
  }
}

async function resolveClient(ctx: {
  userId: string;
  orgId: string;
  role: string;
}) {
  const { userId, orgId } = ctx;
  if (ctx.role !== "client") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Access denied." });
  }

  // The server can resolve legacy client profiles without an existing user link.
  const rows = await pool`
    SELECT id, email, contact_name, status
    FROM clients
    WHERE user_id = ${userId} AND org_id = ${orgId}
    LIMIT 1
  `;
  let client = rows[0];

  if (!client) {
    const linked = await pool`
      UPDATE clients SET user_id = ${userId}
      WHERE id = (
        SELECT clients.id
        FROM clients JOIN users ON lower(clients.email) = lower(users.email)
        WHERE users.id = ${userId} AND clients.org_id = ${orgId}
          AND clients.status = 'active' AND clients.user_id IS NULL
        LIMIT 1
      ) AND org_id = ${orgId} AND user_id IS NULL AND status = 'active'
      RETURNING id, email, contact_name, status
    `;
    client = linked[0];
  }

  if (!client || client.status !== "active") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Access denied." });
  }

  return {
    id: client.id as string,
    orgId,
    email: client.email as string,
    contactName: client.contact_name as string | null,
  };
}

export const portalRouter = createTRPCRouter({
  orgBranding: protectedProcedure.query(async ({ ctx }) => {
    const client = await resolveClient(ctx);

    return withRLS({ userId: ctx.userId, orgId: client.orgId }, async (tx) => {
      return (
        (await tx.query.organizations.findFirst({
          where: eq(organizations.id, client.orgId),
          columns: { name: true, logoUrl: true, accentColor: true, plan: true },
        })) ?? null
      );
    });
  }),

  activeProjects: protectedProcedure.query(async ({ ctx }) => {
    const client = await resolveClient(ctx);

    return withRLS({ userId: ctx.userId, orgId: client.orgId }, async (tx) => {
      return tx.query.projects.findMany({
        where: and(
          eq(projects.clientId, client.id),
          eq(projects.orgId, client.orgId),
          ne(projects.status, "archived"),
        ),
        orderBy: [desc(projects.updatedAt)],
        with: { milestones: true },
      });
    });
  }),

  openInvoices: protectedProcedure.query(async ({ ctx }) => {
    const client = await resolveClient(ctx);

    return withRLS({ userId: ctx.userId, orgId: client.orgId }, async (tx) => {
      const rows = await tx.query.invoices.findMany({
        where: and(
          eq(invoices.clientId, client.id),
          eq(invoices.orgId, client.orgId),
          inArray(invoices.status, ["sent", "overdue"]),
        ),
        orderBy: [desc(invoices.dueDate), desc(invoices.createdAt)],
      });

      return rows.map(
        ({ pdfUrl, pdfStorageBucket, pdfStorageKey, ...invoice }) => ({
          ...invoice,
          pdfSignedUrl:
            invoice.pdfStatus === "ready" &&
            (pdfUrl || (pdfStorageBucket === "invoices-pdf" && pdfStorageKey))
              ? `/api/invoices/${invoice.id}/pdf`
              : null,
        }),
      );
    });
  }),

  allInvoices: protectedProcedure.query(async ({ ctx }) => {
    const client = await resolveClient(ctx);

    return withRLS({ userId: ctx.userId, orgId: client.orgId }, async (tx) => {
      const rows = await tx.query.invoices.findMany({
        where: and(
          eq(invoices.clientId, client.id),
          eq(invoices.orgId, client.orgId),
          ne(invoices.status, "draft"),
        ),
        orderBy: [desc(invoices.createdAt)],
      });

      return rows.map(
        ({ pdfUrl, pdfStorageBucket, pdfStorageKey, ...invoice }) => ({
          ...invoice,
          pdfSignedUrl:
            invoice.pdfStatus === "ready" &&
            (pdfUrl || (pdfStorageBucket === "invoices-pdf" && pdfStorageKey))
              ? `/api/invoices/${invoice.id}/pdf`
              : null,
        }),
      );
    });
  }),

  recentActivity: protectedProcedure.query(async ({ ctx }) => {
    const client = await resolveClient(ctx);

    return withRLS({ userId: ctx.userId, orgId: client.orgId }, async (tx) => {
      return tx
        .select({
          id: activityLogs.id,
          projectId: activityLogs.projectId,
          actorId: activityLogs.actorId,
          eventType: activityLogs.eventType,
          metadata: activityLogs.metadata,
          createdAt: activityLogs.createdAt,
        })
        .from(activityLogs)
        .where(
          and(
            eq(activityLogs.orgId, client.orgId),
            inArray(activityLogs.eventType, CLIENT_VISIBLE_ACTIVITY_EVENTS),
            exists(
              tx
                .select({ one: sql`1` })
                .from(projects)
                .where(
                  and(
                    eq(projects.id, activityLogs.projectId),
                    eq(projects.clientId, client.id),
                    eq(projects.orgId, client.orgId),
                  ),
                ),
            ),
          ),
        )
        .orderBy(desc(activityLogs.createdAt))
        .limit(10);
    });
  }),

  projectById: protectedProcedure
    .input(z.object({ projectId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const client = await resolveClient(ctx);

      return withRLS(
        { userId: ctx.userId, orgId: client.orgId },
        async (tx) => {
          const project = await tx.query.projects.findFirst({
            where: and(
              eq(projects.id, input.projectId),
              eq(projects.clientId, client.id),
              eq(projects.orgId, client.orgId),
            ),
            with: {
              milestones: true,
              members: { with: { user: true } },
            },
          });

          if (!project) {
            throw new TRPCError({
              code: "NOT_FOUND",
              message: "Project not found.",
            });
          }

          return project;
        },
      );
    }),

  projectAssets: protectedProcedure
    .input(z.object({ projectId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const client = await resolveClient(ctx);

      return withRLS(
        { userId: ctx.userId, orgId: client.orgId },
        async (tx) => {
          const project = await tx.query.projects.findFirst({
            where: and(
              eq(projects.id, input.projectId),
              eq(projects.clientId, client.id),
              eq(projects.orgId, client.orgId),
            ),
            columns: { id: true },
          });

          if (!project) {
            throw new TRPCError({
              code: "FORBIDDEN",
              message: "Access denied.",
            });
          }

          const rows = await tx
            .select({
              id: assets.id,
              orgId: assets.orgId,
              projectId: assets.projectId,
              folderId: assets.folderId,
              name: assets.name,
              type: assets.type,
              currentVersionId: assets.currentVersionId,
              approvalStatus: assets.approvalStatus,
              autoApproveAt: assets.autoApproveAt,
              deletedAt: assets.deletedAt,
              createdAt: assets.createdAt,
              updatedAt: assets.updatedAt,
              currentVersion: {
                id: fileVersions.id,
                versionNumber: fileVersions.versionNumber,
                storagePath: fileVersions.storagePath,
                size: fileVersions.size,
                uploadedBy: fileVersions.uploadedBy,
                createdAt: fileVersions.createdAt,
              },
              folder: {
                id: folders.id,
                name: folders.name,
                parentId: folders.parentId,
              },
            })
            .from(assets)
            .leftJoin(
              fileVersions,
              and(
                eq(assets.currentVersionId, fileVersions.id),
                eq(fileVersions.orgId, client.orgId),
                eq(fileVersions.assetId, assets.id),
              ),
            )
            .leftJoin(
              folders,
              and(
                eq(assets.folderId, folders.id),
                eq(folders.orgId, client.orgId),
                eq(folders.projectId, assets.projectId),
              ),
            )
            .where(
              and(
                eq(assets.projectId, input.projectId),
                eq(assets.orgId, client.orgId),
                isNull(assets.deletedAt),
              ),
            )
            .orderBy(desc(assets.updatedAt));

          // Fetch annotations counts and signed urls in parallel
          return Promise.all(
            rows.map(async (row) => {
              const signedUrl = row.currentVersion?.storagePath
                ? await getSignedProjectAssetUrl(row.currentVersion.storagePath)
                : null;

              const commentsModule = await import("@/db/schema");

              const openCountRes = await tx
                .select({ count: sql<number>`count(*)::int` })
                .from(commentsModule.comments)
                .where(
                  and(
                    eq(commentsModule.comments.assetId, row.id),
                    eq(commentsModule.comments.orgId, client.orgId),
                    isNull(commentsModule.comments.parentId),
                    eq(commentsModule.comments.resolved, false),
                  ),
                );

              const totalCountRes = await tx
                .select({ count: sql<number>`count(*)::int` })
                .from(commentsModule.comments)
                .where(
                  and(
                    eq(commentsModule.comments.assetId, row.id),
                    eq(commentsModule.comments.orgId, client.orgId),
                    isNull(commentsModule.comments.parentId),
                  ),
                );

              const annotationsList = await tx.query.comments.findMany({
                where: and(
                  eq(commentsModule.comments.assetId, row.id),
                  eq(commentsModule.comments.orgId, client.orgId),
                  isNull(commentsModule.comments.parentId),
                  eq(commentsModule.comments.resolved, false),
                ),
                with: {
                  author: {
                    columns: {
                      id: true,
                      name: true,
                      avatarUrl: true,
                      email: true,
                    },
                  },
                  replies: {
                    with: {
                      author: {
                        columns: {
                          id: true,
                          name: true,
                          avatarUrl: true,
                          email: true,
                        },
                      },
                    },
                    orderBy: [asc(commentsModule.comments.createdAt)],
                  },
                },
              });

              // Resolve roles
              const authorIds = new Set<string>();
              for (const c of annotationsList) {
                authorIds.add(c.authorId);
                if (c.replies) {
                  for (const r of c.replies) {
                    authorIds.add(r.authorId);
                  }
                }
              }

              const authorIdsArr = Array.from(authorIds);
              const memberships =
                authorIdsArr.length > 0
                  ? await tx.query.orgMemberships.findMany({
                      where: and(
                        eq(commentsModule.orgMemberships.orgId, row.orgId),
                        inArray(
                          commentsModule.orgMemberships.userId,
                          authorIdsArr,
                        ),
                      ),
                      columns: { userId: true, role: true },
                    })
                  : [];
              const roleByUserId = new Map(
                memberships.map((m) => [m.userId, m.role]),
              );

              const formatUser = (
                u: {
                  id: string;
                  name: string | null;
                  avatarUrl: string | null;
                  email: string | null;
                },
                id: string,
              ) => ({
                ...u,
                email: u.email ?? "",
                role: roleByUserId.get(id) ?? null,
              });

              const sortedAnnotations = annotationsList.map((c) => ({
                ...c,
                author: formatUser(c.author, c.authorId),
                replies: c.replies.map((r) => ({
                  ...r,
                  author: formatUser(r.author, r.authorId),
                })),
              }));

              sortedAnnotations.sort((a, b) => {
                const pinA = (a.metadata as CommentMetadata)?.pinNumber ?? 0;
                const pinB = (b.metadata as CommentMetadata)?.pinNumber ?? 0;
                return pinA - pinB;
              });

              return {
                ...row,
                signedUrl,
                openAnnotationsCount: openCountRes[0]?.count ?? 0,
                hasAnnotations: (totalCountRes[0]?.count ?? 0) > 0,
                initialAnnotations: sortedAnnotations,
              };
            }),
          );
        },
      );
    }),

  createPaymentIntent: rateLimitedProcedure
    .input(z.object({ invoiceId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const client = await resolveClient(ctx);
      return createInvoicePaymentIntent({
        userId: ctx.userId,
        client,
        invoiceId: input.invoiceId,
      });
    }),

  /** Approve eligible files owned by the current portal client. */
  bulkApproveForProject: rateLimitedProcedure
    .input(z.object({ projectId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const client = await resolveClient(ctx);
      const occurredAt = new Date();
      const approvedIds = await withRLS(
        { userId: ctx.userId, orgId: client.orgId },
        async (tx) => {
          const project = await tx.query.projects.findFirst({
            where: and(
              eq(projects.id, input.projectId),
              eq(projects.clientId, client.id),
              eq(projects.orgId, client.orgId),
            ),
            columns: { id: true },
          });
          if (!project) {
            throw new TRPCError({
              code: "FORBIDDEN",
              message: "Access denied.",
            });
          }

          return tx.transaction(async (trx) => {
            const approved = await trx
              .update(assets)
              .set({ approvalStatus: "approved", updatedAt: occurredAt })
              .where(
                and(
                  eq(assets.projectId, project.id),
                  eq(assets.orgId, client.orgId),
                  isNull(assets.deletedAt),
                  inArray(assets.approvalStatus, [
                    "pending_review",
                    "changes_requested",
                  ]),
                ),
              )
              .returning({ id: assets.id, name: assets.name });

            if (!approved.length) {
              throw new TRPCError({
                code: "BAD_REQUEST",
                message: "No assets are pending approval.",
              });
            }

            await trx.insert(activityLogs).values({
              orgId: client.orgId,
              projectId: project.id,
              actorId: ctx.userId,
              eventType: "file_approved",
              metadata: {
                event: "asset.approved",
                assetName:
                  approved.length === 1
                    ? approved[0]!.name
                    : `${approved.length} files`,
                actorName: client.contactName || "Client",
              },
            });
            return approved.map(({ id }) => id);
          });
        },
      );
      scheduleWebhookEvents(
        approvedIds.map((id) => ({
          orgId: client.orgId,
          entityId: id,
          type: "file.approved",
          occurredAt: occurredAt.toISOString(),
        })),
      );
      revalidateTag(`org-${client.orgId}-files`, { expire: 0 });
      return { success: true, approvedCount: approvedIds.length };
    }),
});
