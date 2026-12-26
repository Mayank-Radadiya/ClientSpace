"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import type { TransactionScope } from "@/db/rls";
import { withRLS, withSystemRLS } from "@/db/createDrizzleClient";
import {
  activityLogs,
  assets,
  clients,
  comments,
  orgMemberships,
  projectMembers,
  projects,
  users,
} from "@/db/schema";
import { getSessionContext } from "@/lib/auth/session";
import {
  dispatchNotification,
  resolveProjectOwner,
} from "@/inngest/notifications/server";
import { NOTIFICATION_EVENTS } from "@/features/notifications/events";
import {
  createCommentSchema,
  deleteCommentSchema,
  editCommentSchema,
} from "../schemas";

async function verifyAssetAccess(
  tx: TransactionScope,
  userId: string,
  orgId: string,
  assetId: string,
) {
  const asset = await tx.query.assets.findFirst({
    where: and(
      eq(assets.id, assetId),
      eq(assets.orgId, orgId),
      isNull(assets.deletedAt),
    ),
    columns: { id: true, name: true, projectId: true, orgId: true },
  });
  if (!asset) throw new Error("Asset not found.");

  const project = await tx.query.projects.findFirst({
    where: and(eq(projects.id, asset.projectId), eq(projects.orgId, orgId)),
    columns: { id: true, name: true, orgId: true, clientId: true },
  });
  if (!project) throw new Error("Project not found.");

  const userRow = await tx.query.users.findFirst({
    where: eq(users.id, userId),
    columns: { id: true, name: true, email: true },
  });
  if (!userRow) throw new Error("User not found.");

  return { asset, project, userRow };
}

async function dispatchMentionNotifications(args: {
  body: string;
  actorId: string;
  actorName: string;
  asset: { id: string; name: string; projectId: string };
  orgId: string;
  clientId: string | null;
}) {
  const mentionPattern = /@(\w+(?:\s\w+)?)/g;
  const mentions = [...args.body.matchAll(mentionPattern)]
    .map((m) => m[1])
    .filter((m): m is string => Boolean(m));
  if (mentions.length === 0) return;

  // Profiles are private under RLS. Resolve mentions by exact name only
  // among organization members who can access this project.
  const mentionedUsers = await withSystemRLS((tx) =>
    tx
      .select({ id: users.id })
      .from(orgMemberships)
      .innerJoin(users, eq(users.id, orgMemberships.userId))
      .leftJoin(
        projectMembers,
        and(
          eq(projectMembers.projectId, args.asset.projectId),
          eq(projectMembers.userId, users.id),
        ),
      )
      .leftJoin(
        clients,
        and(
          args.clientId ? eq(clients.id, args.clientId) : sql`false`,
          eq(clients.orgId, args.orgId),
          eq(clients.userId, users.id),
          eq(clients.status, "active"),
        ),
      )
      .where(
        and(
          eq(orgMemberships.orgId, args.orgId),
          inArray(users.name, mentions),
          or(
            inArray(orgMemberships.role, ["owner", "admin"]),
            and(
              eq(orgMemberships.role, "member"),
              isNotNull(projectMembers.userId),
            ),
            and(eq(orgMemberships.role, "client"), isNotNull(clients.id)),
          ),
        ),
      ),
  );
  const commentPath = `/projects/${args.asset.projectId}/files/${args.asset.id}`;

  for (const mentioned of mentionedUsers) {
    if (mentioned.id === args.actorId) continue;
    try {
      await dispatchNotification({
        recipientUserId: mentioned.id,
        orgId: args.orgId,
        type: NOTIFICATION_EVENTS.COMMENT_ADDED,
        title: `${args.actorName} mentioned you`,
        body: `In a comment on ${args.asset.name}`,
        actionUrl: commentPath,
        actionLabel: "View comment",
      });
    } catch (err) {
      console.error("[dispatchMentionNotifications] Non-fatal:", err);
    }
  }
}

async function dispatchCommentNotification(args: {
  actorId: string;
  actorName: string;
  actorRole: "owner" | "admin" | "member" | "client";
  asset: { id: string; name: string; projectId: string };
  project: { id: string; name: string; orgId: string; clientId: string | null };
}) {
  try {
    let recipientUserId: string | null = null;

    if (args.actorRole === "client") {
      const owner = await resolveProjectOwner(args.project.orgId);
      if (owner && owner.userId !== args.actorId)
        recipientUserId = owner.userId;
    } else if (args.project.clientId) {
      const clientId = args.project.clientId;
      const clientRow = await withRLS(
        { userId: args.actorId, orgId: args.project.orgId },
        (tx) =>
          tx.query.clients.findFirst({
            where: and(
              eq(clients.id, clientId),
              eq(clients.orgId, args.project.orgId),
              eq(clients.status, "active"),
            ),
            columns: { userId: true },
          }),
      );
      if (clientRow?.userId && clientRow.userId !== args.actorId) {
        recipientUserId = clientRow.userId;
      }
    }

    if (!recipientUserId) return;

    const commentPath = `/projects/${args.project.id}/files/${args.asset.id}`;

    await dispatchNotification({
      recipientUserId,
      orgId: args.project.orgId,
      type: NOTIFICATION_EVENTS.COMMENT_ADDED,
      title: `${args.actorName} commented on ${args.asset.name}`,
      body: `In project: ${args.project.name}`,
      actionUrl: commentPath,
      actionLabel: "View comment",
      metadata: { assetName: args.asset.name, projectName: args.project.name },
    });
  } catch (err) {
    console.error("[dispatchCommentNotification] Non-fatal:", err);
  }
}

/** Create a comment on a file in the active organization. */
export async function createCommentAction(rawInput: unknown) {
  const ctx = await getSessionContext();
  if (!ctx) return { error: "Unauthorized." };

  const parsed = createCommentSchema.safeParse(rawInput);
  if (!parsed.success)
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };

  const { body, assetId, parentId } = parsed.data;

  const result = await withRLS(ctx, async (tx) => {
    let access;
    try {
      access = await verifyAssetAccess(tx, ctx.userId, ctx.orgId, assetId);
    } catch (e) {
      return { error: e instanceof Error ? e.message : "Access denied." };
    }

    if (ctx.role === "client") {
      const clientRow = await tx.query.clients.findFirst({
        where: and(
          eq(clients.userId, ctx.userId),
          eq(clients.orgId, ctx.orgId),
        ),
        columns: { id: true },
      });
      if (!clientRow || access.project.clientId !== clientRow.id) {
        return { error: "Access denied." };
      }
    }

    if (parentId) {
      const parent = await tx.query.comments.findFirst({
        where: and(
          eq(comments.id, parentId),
          eq(comments.orgId, ctx.orgId),
          eq(comments.assetId, assetId),
          isNull(comments.parentId),
          isNull(comments.deletedAt),
        ),
        columns: { id: true },
      });
      if (!parent) {
        return {
          error:
            "You cannot reply to a reply. Please reply to the main thread instead.",
        };
      }
    }

    const [newComment] = await tx
      .insert(comments)
      .values({
        orgId: ctx.orgId,
        projectId: access.project.id,
        assetId,
        authorId: ctx.userId,
        body,
        parentId: parentId ?? null,
      })
      .returning({ id: comments.id });

    await tx.insert(activityLogs).values({
      orgId: ctx.orgId,
      projectId: access.project.id,
      actorId: ctx.userId,
      eventType: "comment_added",
      metadata: {
        event: "comment.created",
        bodySnippet: body.slice(0, 120),
        assetId,
      },
    });

    return { access, commentId: newComment?.id ?? "" };
  });

  if (!result.access) return { error: result.error };

  // Finish the write transaction before looking up recipients or enqueueing.
  const { access, commentId } = result;
  const actorName = access.userRow.name ?? access.userRow.email ?? "Someone";
  await dispatchCommentNotification({
    actorId: ctx.userId,
    actorName,
    actorRole: ctx.role,
    asset: access.asset,
    project: access.project,
  });

  try {
    await dispatchMentionNotifications({
      body,
      actorId: ctx.userId,
      actorName,
      asset: access.asset,
      orgId: ctx.orgId,
      clientId: access.project.clientId,
    });
  } catch {
    console.error("[createCommentAction] Could not resolve mention recipients");
  }

  revalidatePath(`/projects/${access.project.id}/files/${assetId}`);
  return { success: true as const, commentId };
}

/** Edit a comment authored by the current user. */
export async function editCommentAction(rawInput: unknown) {
  const ctx = await getSessionContext();
  if (!ctx) return { error: "Unauthorized." };

  const parsed = editCommentSchema.safeParse(rawInput);
  if (!parsed.success) return { error: "Invalid input." };

  return withRLS(ctx, async (tx) => {
    const { commentId, body } = parsed.data;

    const existing = await tx.query.comments.findFirst({
      where: and(
        eq(comments.id, commentId),
        eq(comments.orgId, ctx.orgId),
        isNull(comments.deletedAt),
      ),
      columns: { id: true, authorId: true, assetId: true, projectId: true },
    });
    if (!existing) return { error: "Comment not found." };
    if (existing.authorId !== ctx.userId) {
      return { error: "You can only edit your own comments." };
    }

    await tx
      .update(comments)
      .set({ body, editedAt: new Date() })
      .where(and(eq(comments.id, commentId), eq(comments.orgId, ctx.orgId)));

    revalidatePath(`/projects/${existing.projectId}/files/${existing.assetId}`);
    return { success: true as const };
  });
}

/** Hide a comment in the active organization. */
export async function deleteCommentAction(rawInput: unknown) {
  const ctx = await getSessionContext();
  if (!ctx) return { error: "Unauthorized." };
  if (ctx.role !== "admin" && ctx.role !== "owner") {
    return { error: "Only admins can hide comments." };
  }

  const parsed = deleteCommentSchema.safeParse(rawInput);
  if (!parsed.success) return { error: "Invalid input." };

  return withRLS(ctx, async (tx) => {
    const { commentId } = parsed.data;

    const existing = await tx.query.comments.findFirst({
      where: and(
        eq(comments.id, commentId),
        eq(comments.orgId, ctx.orgId),
        isNull(comments.deletedAt),
      ),
      columns: { id: true, assetId: true, projectId: true },
    });
    if (!existing) return { error: "Comment not found." };

    await tx
      .update(comments)
      .set({ deletedAt: new Date() })
      .where(and(eq(comments.id, commentId), eq(comments.orgId, ctx.orgId)));

    revalidatePath(`/projects/${existing.projectId}/files/${existing.assetId}`);
    return { success: true as const };
  });
}
