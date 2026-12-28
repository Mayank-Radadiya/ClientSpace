import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import {
  createTRPCRouter,
  protectedProcedure,
  rateLimitedProcedure,
} from "@/lib/trpc/init";
import { withRLS, withSystemRLS } from "@/db/createDrizzleClient";
import { createClient } from "@/lib/supabase/server";
import { createShortLivedSignedUrl } from "@/lib/storage/private-documents";
import { revalidateTag } from "next/cache";
import {
  activityLogs,
  assets,
  clients,
  fileVersions,
  folders,
  invoices,
  organizations,
  projects,
} from "@/db/schema";
import { scheduleWebhookEvents } from "@/features/webhooks/server/events";
import {
  createInvoicePaymentIntent,
  getInvoicePaymentStatus,
} from "./payments";

import { signProjectFiles } from "@/features/files/server/preview";
import { getFilePreviewType } from "@/features/files/preview-type";
import { listPortalActivity } from "./activity";
import { loadProofAnnotations } from "./annotations";

async function resolveClient(ctx: {
  userId: string;
  orgId: string;
  role: string;
}) {
  const { userId, orgId } = ctx;
  if (ctx.role !== "client") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Access denied." });
  }

  const columns = { id: true, email: true, contactName: true } as const;
  const active = and(
    eq(clients.orgId, orgId),
    eq(clients.status, "active"),
    ne(clients.lifecycleStatus, "archived"),
  );
  const client = await withRLS(ctx, (tx) =>
    tx.query.clients.findFirst({
      columns,
      where: and(active, eq(clients.userId, userId)),
    }),
  );
  if (client) return { ...client, orgId };

  // Legacy profiles have no user link. Only Auth can attest to the address.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user?.id === userId && user.email_confirmed_at && user.email) {
    const email = user.email;
    const [linked] = await withSystemRLS((tx) =>
      tx
        .update(clients)
        .set({ userId })
        .where(
          and(
            active,
            isNull(clients.userId),
            sql`lower(${clients.email}) = lower(${email})`,
            sql`EXISTS (SELECT 1 FROM public.org_memberships
              WHERE org_id = ${orgId} AND user_id = ${userId} AND role = 'client')`,
            sql`NOT EXISTS (SELECT 1 FROM public.clients
              WHERE org_id = ${orgId} AND user_id = ${userId})`,
            // Fail closed if the legacy address identifies multiple profiles.
            sql`1 = (SELECT count(*) FROM public.clients
              WHERE org_id = ${orgId} AND lower(email) = lower(${email}))`,
          ),
        )
        .returning({
          id: clients.id,
          email: clients.email,
          contactName: clients.contactName,
        }),
    );
    if (linked) return { ...linked, orgId };
  }

  throw new TRPCError({ code: "FORBIDDEN", message: "Access denied." });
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

    return listPortalActivity({
      orgId: client.orgId,
      userId: ctx.userId,
      clientId: client.id,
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

      const rows = await withRLS(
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

          const annotations = await loadProofAnnotations(
            tx,
            client.orgId,
            rows.map(({ id }) => id),
          );
          return rows.map((row) => {
            const initialAnnotations = annotations.get(row.id) ?? [];
            return {
              ...row,
              openAnnotationsCount: initialAnnotations.filter(
                (item) => !item.resolved,
              ).length,
              hasAnnotations: initialAnnotations.length > 0,
              initialAnnotations,
            };
          });
        },
      );

      const downloads: Array<{ index: number; key: string }> = [];
      const signedUrls = await signProjectFiles(
        rows.map((row, index) => {
          const key = row.currentVersion?.storagePath;
          if (!key || !getFilePreviewType(row.type)) return null;
          if (
            row.type.split(";", 1)[0]?.trim().toLowerCase() !== "image/svg+xml"
          )
            return key;
          downloads.push({ index, key });
          return null;
        }),
      );
      // Keep active SVG content out of the inline preview signer.
      if (downloads.length) {
        const supabase = await createClient();
        for (const { index, key } of downloads) {
          signedUrls[index] = await createShortLivedSignedUrl(
            {
              bucket: "project-files",
              key,
              expiresInSeconds: 300,
              download: true,
            },
            supabase,
          );
        }
      }
      return rows.map((row, index) => ({
        ...row,
        signedUrl: signedUrls[index] ?? null,
      }));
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

  paymentStatus: rateLimitedProcedure
    .input(z.object({ invoiceId: z.uuid() }))
    .query(async ({ ctx, input }) => {
      const client = await resolveClient(ctx);
      return getInvoicePaymentStatus(ctx.userId, client, input.invoiceId);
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
      return { success: true, approvedCount: approvedIds.length, approvedIds };
    }),
});
