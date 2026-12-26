"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath, revalidateTag } from "next/cache";
import { headers } from "next/headers";
import { and, eq, isNull, ne } from "drizzle-orm";
import { getSessionContext } from "@/lib/auth/session";
import { withRLS } from "@/db/createDrizzleClient";
import { activityLogs, assets, clients, projects, users } from "@/db/schema";
import {
  dispatchNotification,
  resolveNotificationRecipients,
} from "@/inngest/notifications/server";
import { NOTIFICATION_EVENTS } from "@/features/notifications/events";
import { scheduleWebhookEvents } from "@/features/webhooks/server/events";
import { updateAssetStatusSchema } from "../schemas";

/** Record an approval or change request for an accessible project asset. */
export async function updateAssetStatusAction(
  rawInput: unknown,
): Promise<{ success: true } | { error: string }> {
  const ctx = await getSessionContext();
  if (!ctx) return { error: "Unauthorized." };

  const parsed = updateAssetStatusSchema.safeParse(rawInput);
  if (!parsed.success) return { error: "Invalid input." };

  const { assetId, projectId, status, previewMode } = parsed.data;
  const approved = status === "approved";

  const result = await withRLS(ctx, async (tx) => {
    const { orgId } = ctx;
    let clientId: string | undefined;
    let contactName: string | null = null;

    if (previewMode) {
      if (ctx.role !== "owner" && ctx.role !== "admin")
        return { error: "Access denied." };
    } else {
      if (ctx.role !== "client") return { error: "Access denied." };
      const client = await tx.query.clients.findFirst({
        where: and(
          eq(clients.userId, ctx.userId),
          eq(clients.orgId, orgId),
          eq(clients.status, "active"),
        ),
        columns: { id: true, contactName: true },
      });
      if (!client) return { error: "Access denied." };
      clientId = client.id;
      contactName = client.contactName;
    }

    const project = await tx.query.projects.findFirst({
      where: and(
        eq(projects.id, projectId),
        eq(projects.orgId, orgId),
        clientId ? eq(projects.clientId, clientId) : undefined,
      ),
      columns: { id: true, name: true },
    });
    if (!project) return { error: "Access denied." };

    const assetScope = and(
      eq(assets.id, assetId),
      eq(assets.projectId, projectId),
      eq(assets.orgId, orgId),
      isNull(assets.deletedAt),
    );
    const asset = await tx.query.assets.findFirst({
      where: assetScope,
      columns: { id: true, name: true, approvalStatus: true },
    });
    if (!asset) return { error: "Asset not found." };

    if (asset.approvalStatus === "approved" && status === "approved") {
      return { error: "This asset is already approved." };
    }

    const actor = await tx.query.users.findFirst({
      where: eq(users.id, ctx.userId),
      columns: { name: true, email: true },
    });

    const actorName =
      actor?.name ??
      contactName ??
      actor?.email?.split("@")[0] ??
      (previewMode ? "Preview User" : "Client User");

    const headersList = await headers();
    const ipAddress =
      headersList.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      headersList.get("x-real-ip") ??
      undefined;

    const eventType =
      status === "approved" ? "file_approved" : "changes_requested";
    const activityEvent =
      status === "approved" ? "asset.approved" : "asset.changes_requested";

    const occurredAt = new Date();
    const committed = await tx.transaction(async (trx) => {
      const [changed] = await trx
        .update(assets)
        .set({ approvalStatus: status, updatedAt: occurredAt })
        .where(
          and(
            assetScope,
            status === "approved"
              ? ne(assets.approvalStatus, "approved")
              : undefined,
          ),
        )
        .returning({ id: assets.id });
      if (!changed) return null;

      await trx.insert(activityLogs).values({
        orgId,
        projectId,
        actorId: ctx.userId,
        eventType,
        metadata: {
          event: activityEvent,
          assetName: asset.name,
          actorName,
          ipAddress,
        },
      });
      return true;
    });
    if (!committed) return { error: "This asset is already approved." };

    return {
      success: true,
      assetName: asset.name,
      projectName: project.name,
      actorName,
      occurredAt: occurredAt.toISOString(),
      sourceId: randomUUID(),
    } as const;
  });
  if (result.success !== true) return result;

  const { orgId, userId } = ctx;
  const { assetName, projectName, actorName } = result;

  async function notifyRecipients(workspaceSlackHandled: boolean) {
    try {
      const recipients = await resolveNotificationRecipients(
        orgId,
        projectId,
        assetId,
        userId,
      );
      await Promise.all(
        recipients.map((recipientUserId) =>
          dispatchNotification({
            recipientUserId,
            orgId,
            ...(workspaceSlackHandled && { workspaceSlackHandled: true }),
            type: approved
              ? NOTIFICATION_EVENTS.ASSET_APPROVED
              : NOTIFICATION_EVENTS.ASSET_CHANGES_REQUESTED,
            title: approved
              ? `File approved: ${assetName}`
              : `Changes requested: ${assetName}`,
            body: `${actorName} ${approved ? "approved" : "requested changes for"} ${assetName} in ${projectName}.`,
            actionUrl: `/projects/${projectId}`,
            actionLabel: "View project",
            metadata: { assetName, projectName, actorName },
          }),
        ),
      );
    } catch {
      console.error(
        "[updateAssetStatusAction] Could not enqueue notifications",
      );
    }
  }

  const scheduled =
    !previewMode &&
    scheduleWebhookEvents(
      [
        {
          orgId,
          entityId: assetId,
          type: approved ? "file.approved" : "file.changes_requested",
          occurredAt: result.occurredAt,
          sourceId: result.sourceId,
        },
      ],
      notifyRecipients,
    );
  if (!scheduled) await notifyRecipients(false);

  revalidateTag(`org-${orgId}-files`, { expire: 0 });
  revalidatePath(`/portal/projects/${projectId}/files`);
  revalidatePath(`/projects/${projectId}/files`);
  revalidatePath(`/projects/${projectId}`);
  revalidatePath("/dashboard");
  return { success: true };
}
