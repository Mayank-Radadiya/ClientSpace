import {
  and,
  desc,
  eq,
  gt,
  ilike,
  or,
  sql,
  type SQLWrapper,
} from "drizzle-orm";
import type { z } from "zod";
import type { TransactionScope } from "@/db/rls";
import {
  clients,
  messageReadStates,
  messages,
  messageThreads,
  projects,
} from "@/db/schema";
import type { getThreadInput, listThreadInput, optionsInput } from "../schemas";
import {
  activeMessageClient,
  requireTarget,
  requireThread,
  threadScope,
  type Audience,
} from "./access";

type Key = { id: string; at: string };

function timestampKey(column: SQLWrapper) {
  // Keep Postgres precision for keyset pagination and the read cursor.
  return sql<string>`to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
}

function before(date: SQLWrapper, id: SQLWrapper, cursor?: Key) {
  return (
    cursor &&
    sql`(${date}, ${id}) < (${cursor.at}::timestamptz, ${cursor.id}::uuid)`
  );
}

function paginate<T extends { id: string }>(
  rows: T[],
  limit: number,
  timestamp: (row: T) => string,
) {
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    items: page,
    nextCursor:
      rows.length > limit && last ? { at: timestamp(last), id: last.id } : null,
  };
}

function pattern(search?: string) {
  return search && `%${search.replace(/[\\%_]/g, "\\$&")}%`;
}

/** List visible threads in inbox order with a per-viewer unread count. */
export async function queryThreads(
  tx: TransactionScope,
  audience: Audience,
  input: z.output<typeof listThreadInput>,
) {
  const sameThread = sql`m.org_id = ${messageThreads.orgId} AND m.thread_id = ${messageThreads.id}`;
  const count = sql<number>`(SELECT count(*)::int FROM messages m
    WHERE ${sameThread} AND m.sender_id <> ${audience.userId}
    AND m.created_at > coalesce(${messageReadStates.lastReadAt}, '-infinity'::timestamptz))`;
  const preview = sql<string | null>`(SELECT left(m.body, 160) FROM messages m
    WHERE ${sameThread} ORDER BY m.created_at DESC, m.id DESC LIMIT 1)`;
  const search = pattern(input.search);
  const rows = await tx
    .select({
      id: messageThreads.id,
      subject: messageThreads.subject,
      lastMessageAt: timestampKey(messageThreads.lastMessageAt),
      clientName: clients.companyName,
      projectName: projects.name,
      unreadCount: count,
      preview,
    })
    .from(messageThreads)
    .innerJoin(
      clients,
      and(
        eq(clients.id, messageThreads.clientId),
        eq(clients.orgId, messageThreads.orgId),
      ),
    )
    .leftJoin(
      projects,
      and(
        eq(projects.id, messageThreads.projectId),
        eq(projects.orgId, messageThreads.orgId),
      ),
    )
    .leftJoin(
      messageReadStates,
      and(
        eq(messageReadStates.orgId, messageThreads.orgId),
        eq(messageReadStates.threadId, messageThreads.id),
        eq(messageReadStates.userId, audience.userId),
      ),
    )
    .where(
      and(
        threadScope(audience),
        before(messageThreads.lastMessageAt, messageThreads.id, input.cursor),
        input.unreadOnly ? sql`${count} > 0` : undefined,
        search
          ? or(
              ilike(messageThreads.subject, search),
              ilike(clients.companyName, search),
              ilike(projects.name, search),
            )
          : undefined,
      ),
    )
    .orderBy(desc(messageThreads.lastMessageAt), desc(messageThreads.id))
    .limit(input.limit + 1);
  return paginate(rows, input.limit, (row) => row.lastMessageAt);
}

/** Page through the messages in a verified conversation, newest first. */
export async function queryThread(
  tx: TransactionScope,
  audience: Audience,
  input: z.output<typeof getThreadInput>,
) {
  const thread = await requireThread(tx, audience, input.threadId);
  const rows = await tx
    .select({
      id: messages.id,
      createdAt: timestampKey(messages.createdAt),
      senderRole: messages.senderRole,
      body: messages.body,
      isMine: sql<boolean>`${messages.senderId} = ${audience.userId}`,
    })
    .from(messages)
    .where(
      and(
        eq(messages.orgId, audience.orgId),
        eq(messages.threadId, thread.id),
        before(messages.createdAt, messages.id, input.cursor),
      ),
    )
    .orderBy(desc(messages.createdAt), desc(messages.id))
    .limit(input.limit + 1);

  return { thread, ...paginate(rows, input.limit, (row) => row.createdAt) };
}

/** Offer paginated active clients and matching accessible projects for creation. */
export async function queryComposeOptions(
  tx: TransactionScope,
  audience: Audience,
  input: z.output<typeof optionsInput>,
) {
  const search = pattern(input.search);
  const limit = 30;
  const rows =
    input.kind === "clients"
      ? audience.senderRole === "client"
        ? []
        : await tx
            .select({ id: clients.id, name: clients.companyName })
            .from(clients)
            .where(
              and(
                eq(clients.orgId, audience.orgId),
                activeMessageClient,
                search ? ilike(clients.companyName, search) : undefined,
                input.cursor ? gt(clients.id, input.cursor) : undefined,
              ),
            )
            .orderBy(clients.id)
            .limit(limit + 1)
      : await tx
          .select({ id: projects.id, name: projects.name })
          .from(projects)
          .where(
            and(
              eq(projects.orgId, audience.orgId),
              eq(
                projects.clientId,
                await requireTarget(tx, audience, input.clientId),
              ),
              search ? ilike(projects.name, search) : undefined,
              input.cursor ? gt(projects.id, input.cursor) : undefined,
            ),
          )
          .orderBy(projects.id)
          .limit(limit + 1);
  return {
    items: rows.slice(0, limit),
    nextCursor: rows.length > limit ? rows[limit - 1]?.id : null,
  };
}
