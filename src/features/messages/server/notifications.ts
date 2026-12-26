import { and, eq, inArray, ne } from "drizzle-orm";
import { withSystemRLS } from "@/db/createDrizzleClient";
import { clients, orgMemberships } from "@/db/schema";
import { workspacePortalPath } from "@/lib/auth/portal-destination";
import { dispatchNotification } from "@/inngest/notifications/server";
import { NOTIFICATION_EVENTS } from "@/features/notifications/events";
import { activeMessageClient, teamRoles, type Audience } from "./access";

/** Enqueue a generic alert after the RLS-verified message transaction commits. */
export async function notifyMessageRecipients(
  audience: Audience,
  thread: { id: string; clientId: string },
) {
  const { orgId, senderRole, userId } = audience;
  const org = eq(orgMemberships.orgId, orgId);
  const recipient = { userId: orgMemberships.userId };

  try {
    // Clients cannot enumerate agency members. This lookup is restricted to
    // the opposite audience of the conversation already verified by RLS.
    const recipients = await withSystemRLS(async (tx) =>
      senderRole === "client"
        ? tx
            .select(recipient)
            .from(orgMemberships)
            .where(
              and(
                org,
                inArray(orgMemberships.role, teamRoles),
                ne(orgMemberships.userId, userId),
              ),
            )
        : tx
            .select(recipient)
            .from(orgMemberships)
            .innerJoin(
              clients,
              and(
                eq(clients.orgId, orgId),
                eq(clients.userId, orgMemberships.userId),
                eq(clients.id, thread.clientId),
                activeMessageClient,
              ),
            )
            .where(
              and(
                org,
                eq(orgMemberships.role, "client"),
                ne(orgMemberships.userId, userId),
              ),
            ),
    );
    const path = senderRole === "client" ? "/messages" : "/portal/messages";
    const actionUrl = workspacePortalPath(orgId, `${path}?thread=${thread.id}`);
    const results = await Promise.allSettled(
      recipients.map(({ userId: recipientUserId }) =>
        dispatchNotification({
          orgId,
          recipientUserId,
          type: NOTIFICATION_EVENTS.MESSAGE_RECEIVED,
          title: "New message",
          body: "Open your workspace to read the message.",
          actionUrl,
          actionLabel: "Open conversation",
        }),
      ),
    );
    if (results.some(({ status }) => status === "rejected"))
      console.error("[messages] Could not enqueue one or more notifications.");
  } catch {
    // The message already exists. A queue failure must not prompt a duplicate send.
    console.error("[messages] Could not dispatch notifications.");
  }
}
