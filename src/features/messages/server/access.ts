import { and, eq, ne } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import type { TransactionScope } from "@/db/rls";
import { clients, messageThreads, orgMemberships, projects } from "@/db/schema";
import type { TRPCContext } from "@/lib/trpc/init";
import type { MessagingWorkspace } from "../schemas";

export type Audience = Pick<TRPCContext, "orgId" | "userId"> &
  (
    | { senderRole: "client"; clientId: string }
    | { senderRole: "team"; clientId?: undefined }
  );

/** Treat archived client relationships as unavailable even while login remains active. */
export const activeMessageClient = and(
  eq(clients.status, "active"),
  ne(clients.lifecycleStatus, "archived"),
);

export const teamRoles = ["owner", "admin", "member"] as const;

function deny() {
  return new TRPCError({
    code: "FORBIDDEN",
    message: "Messaging is unavailable for this account.",
  });
}

/** Recheck the current membership and resolve the exact active client link. */
export async function messagingAudience(
  tx: TransactionScope,
  { orgId, userId, role }: TRPCContext,
  expected?: MessagingWorkspace,
): Promise<Audience> {
  // The browser scopes its cached inbox by this snapshot. The session still
  // determines access, so a stale tab cannot submit to a different workspace.
  if (
    expected &&
    (expected.orgId !== orgId ||
      expected.userId !== userId ||
      expected.role !== role)
  )
    throw deny();

  const membership = await tx.query.orgMemberships.findFirst({
    where: and(
      eq(orgMemberships.orgId, orgId),
      eq(orgMemberships.userId, userId),
    ),
    columns: { role: true },
  });
  if (!membership || membership.role !== role) throw deny();
  if (membership.role !== "client")
    return { orgId, userId, senderRole: "team" };

  const linked = await tx.query.clients.findMany({
    where: and(
      eq(clients.orgId, orgId),
      eq(clients.userId, userId),
      activeMessageClient,
    ),
    columns: { id: true },
    limit: 2,
  });
  const [client] = linked;
  if (!client || linked.length !== 1) throw deny();
  return { orgId, userId, senderRole: "client", clientId: client.id };
}

/** Add the active organization and, for portal users, the exact client to a thread query. */
export function threadScope(audience: Audience) {
  return and(
    eq(messageThreads.orgId, audience.orgId),
    audience.clientId
      ? eq(messageThreads.clientId, audience.clientId)
      : undefined,
  );
}

/** Resolve a visible thread without revealing inaccessible records. */
export async function requireThread(
  tx: TransactionScope,
  audience: Audience,
  id: string,
) {
  const thread = await tx.query.messageThreads.findFirst({
    where: and(threadScope(audience), eq(messageThreads.id, id)),
    columns: { id: true, clientId: true, subject: true, projectId: true },
  });
  if (!thread)
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Conversation unavailable.",
    });
  return thread;
}

/** Validate a conversation target inside the caller's existing tenant transaction. */
export async function requireTarget(
  tx: TransactionScope,
  audience: Audience,
  requestedId?: string,
  projectId?: string,
) {
  const target = audience.clientId ?? requestedId;
  const unavailable = new TRPCError({
    code: "NOT_FOUND",
    message: "Client or project unavailable.",
  });
  if (!target || (audience.clientId && requestedId && requestedId !== target))
    throw unavailable;

  if (audience.senderRole === "team") {
    const client = await tx.query.clients.findFirst({
      where: and(
        eq(clients.id, target),
        eq(clients.orgId, audience.orgId),
        activeMessageClient,
      ),
      columns: { id: true },
    });
    if (!client) throw unavailable;
  }
  if (projectId) {
    const project = await tx.query.projects.findFirst({
      where: and(
        eq(projects.id, projectId),
        eq(projects.orgId, audience.orgId),
        eq(projects.clientId, target),
      ),
      columns: { id: true },
    });
    if (!project) throw unavailable;
  }
  return target;
}
