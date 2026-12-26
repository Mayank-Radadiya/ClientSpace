import { and, eq, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { withRLS } from "@/db/createDrizzleClient";
import type { TransactionScope } from "@/db/rls";
import { messages } from "@/db/schema";
import {
  createTRPCRouter,
  protectedProcedure,
  publicProcedure,
} from "@/lib/trpc/init";
import {
  createThreadInput,
  getThreadInput,
  listThreadInput,
  markReadInput,
  optionsInput,
  sendMessageInput,
} from "../schemas";
import {
  messagingAudience,
  requireTarget,
  requireThread,
  type Audience,
} from "./access";
import { notifyMessageRecipients } from "./notifications";
import { queryComposeOptions, queryThread, queryThreads } from "./queries";
import { enforceMessagingWriteLimit } from "./rate-limit";

async function insertMessage(
  tx: TransactionScope,
  audience: Audience,
  threadId: string,
  body: string,
) {
  // The Phase 4 insert trigger advances last_message_at for both roles.
  // The authenticated role has INSERT grants only for the user-writable columns.
  const [message] = await tx.execute<{ id: string }>(sql`
    INSERT INTO messages (org_id, thread_id, sender_id, sender_role, body)
    VALUES (${audience.orgId}, ${threadId}, ${audience.userId}, ${audience.senderRole}, ${body})
    RETURNING id
  `);
  if (!message) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
  return message;
}

const safeErrors = publicProcedure.use(async ({ next }) => {
  const result = await next();
  if (!result.ok && result.error.code === "INTERNAL_SERVER_ERROR") {
    console.error("[messages] A conversation operation failed.");
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Could not complete the conversation request. Try again.",
    });
  }
  return result;
});

const reads = protectedProcedure.concat(safeErrors);
const writes = reads.use(async ({ ctx, next }) => {
  await enforceMessagingWriteLimit(ctx.userId);
  return next();
});

/** Authenticated text conversations in the session's active organization. */
export const messagesRouter = createTRPCRouter({
  listThreads: reads
    .input(listThreadInput)
    .query(({ ctx, input }) =>
      withRLS(ctx, async (tx) =>
        queryThreads(
          tx,
          await messagingAudience(tx, ctx, input.workspace),
          input,
        ),
      ),
    ),

  getThread: reads
    .input(getThreadInput)
    .query(({ ctx, input }) =>
      withRLS(ctx, async (tx) =>
        queryThread(
          tx,
          await messagingAudience(tx, ctx, input.workspace),
          input,
        ),
      ),
    ),

  composeOptions: reads
    .input(optionsInput)
    .query(({ ctx, input }) =>
      withRLS(ctx, async (tx) =>
        queryComposeOptions(
          tx,
          await messagingAudience(tx, ctx, input.workspace),
          input,
        ),
      ),
    ),

  createThread: writes
    .input(createThreadInput)
    .mutation(async ({ ctx, input }) => {
      const { thread, message, audience } = await withRLS(ctx, async (tx) => {
        const audience = await messagingAudience(tx, ctx, input.workspace);
        const clientId = await requireTarget(
          tx,
          audience,
          input.clientId,
          input.projectId,
        );
        const [created] = await tx.execute<{ id: string }>(sql`
        INSERT INTO message_threads (org_id, client_id, project_id, subject, created_by)
        VALUES (${ctx.orgId}, ${clientId}, ${input.projectId ?? null}, ${input.subject}, ${ctx.userId})
        RETURNING id
      `);
        if (!created) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        const thread = { id: created.id, clientId };
        return {
          thread,
          message: await insertMessage(tx, audience, thread.id, input.body),
          audience,
        };
      });
      await notifyMessageRecipients(audience, thread);
      return { id: thread.id, messageId: message.id };
    }),

  sendMessage: writes
    .input(sendMessageInput)
    .mutation(async ({ ctx, input }) => {
      const { message, audience, thread } = await withRLS(ctx, async (tx) => {
        const audience = await messagingAudience(tx, ctx, input.workspace);
        const thread = await requireThread(tx, audience, input.threadId);
        return {
          message: await insertMessage(tx, audience, thread.id, input.body),
          audience,
          thread,
        };
      });
      await notifyMessageRecipients(audience, thread);
      return message;
    }),

  markThreadRead: writes.input(markReadInput).mutation(({ ctx, input }) =>
    withRLS(ctx, async (tx) => {
      const thread = await requireThread(
        tx,
        await messagingAudience(tx, ctx, input.workspace),
        input.threadId,
      );
      const [seen] = await tx
        .select({ at: sql<string>`${messages.createdAt}::text` })
        .from(messages)
        .where(
          and(
            eq(messages.id, input.messageId),
            eq(messages.orgId, ctx.orgId),
            eq(messages.threadId, thread.id),
          ),
        )
        .limit(1);
      if (!seen)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Message unavailable.",
        });

      await tx.execute(sql`
        INSERT INTO message_read_states (org_id, thread_id, user_id, last_read_at)
        VALUES (${ctx.orgId}, ${thread.id}, ${ctx.userId}, ${seen.at}::timestamptz)
        ON CONFLICT (thread_id, user_id)
        DO UPDATE SET last_read_at = greatest(message_read_states.last_read_at, excluded.last_read_at)
      `);
      return { ok: true };
    }),
  ),
});
