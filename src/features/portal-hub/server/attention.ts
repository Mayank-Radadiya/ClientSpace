import {
  and,
  count,
  desc,
  eq,
  inArray,
  isNull,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { withSystemRLS } from "@/db/createDrizzleClient";
import {
  assets,
  contracts,
  invoices,
  messageReadStates,
  messages,
  messageThreads,
  onboardingChecklistItems,
  projects,
} from "@/db/schema";
import type { TRPCContext } from "@/lib/trpc/init";
import { ownedProject, requirePortalClient, withPortalClient } from "./access";

const previewSize = 5;

function preview<T>(rows: T[]) {
  return {
    items: rows.slice(0, previewSize),
    hasMore: rows.length > previewSize,
  };
}

async function available<T>(read: Promise<T>) {
  try {
    return await read;
  } catch (error) {
    if (error instanceof TRPCError && error.code === "FORBIDDEN") throw error;
    return null;
  }
}

function pendingFiles(ctx: TRPCContext) {
  return withPortalClient(ctx, async (tx, viewer) =>
    preview(
      await tx
        .select({
          id: assets.id,
          name: assets.name,
          projectId: projects.id,
          projectName: projects.name,
        })
        .from(assets)
        .innerJoin(projects, ownedProject(viewer, assets))
        .where(
          and(
            eq(assets.orgId, viewer.orgId),
            eq(assets.approvalStatus, "pending_review"),
            isNull(assets.deletedAt),
          ),
        )
        .orderBy(desc(assets.updatedAt), desc(assets.id))
        .limit(previewSize + 1),
    ),
  );
}

function unsignedContracts(ctx: TRPCContext) {
  // Contract table RLS is team-only. Recheck the portal entitlement inside
  // this privileged transaction and keep the projection safe for the client.
  return withSystemRLS(async (tx) => {
    const viewer = await requirePortalClient(tx, ctx);
    return preview(
      await tx
        .select({
          id: contracts.id,
          title: contracts.title,
          status: contracts.status,
          hasActiveSigningLink: sql<boolean>`(${contracts.signingToken} is not null
            and coalesce(${contracts.signingTokenExpiresAt} > statement_timestamp(), false))`,
        })
        .from(contracts)
        .leftJoin(projects, ownedProject(viewer, contracts))
        .where(
          and(
            eq(contracts.orgId, viewer.orgId),
            eq(contracts.clientId, viewer.clientId),
            or(isNull(contracts.projectId), eq(projects.orgId, viewer.orgId)),
            inArray(contracts.status, ["sent", "viewed"]),
            isNull(contracts.signedAt),
          ),
        )
        .orderBy(desc(contracts.createdAt), desc(contracts.id))
        .limit(previewSize + 1),
    );
  });
}

function unpaidInvoices(ctx: TRPCContext) {
  return withPortalClient(ctx, async (tx, viewer) => {
    const project = ownedProject(viewer, invoices);
    const scope = and(
      eq(invoices.orgId, viewer.orgId),
      eq(invoices.clientId, viewer.clientId),
      or(isNull(invoices.projectId), eq(projects.orgId, viewer.orgId)),
      inArray(invoices.status, ["sent", "overdue"]),
      isNull(invoices.paidAt),
    );
    const rows = await tx
      .select({
        id: invoices.id,
        number: invoices.number,
        status: invoices.status,
        currency: invoices.currency,
        amountCents: invoices.amountCents,
      })
      .from(invoices)
      .leftJoin(projects, project)
      .where(scope)
      .orderBy(
        sql`${invoices.status} = 'overdue' desc`,
        sql`${invoices.dueDate} asc nulls last`,
        desc(invoices.createdAt),
        desc(invoices.id),
      )
      .limit(previewSize + 1);
    const totals = await tx
      .select({
        currency: invoices.currency,
        cents: sql<number>`sum(${invoices.amountCents})`.mapWith(Number),
      })
      .from(invoices)
      .leftJoin(projects, project)
      .where(scope)
      .groupBy(invoices.currency)
      .orderBy(sql`${invoices.currency}::text`);
    return { ...preview(rows), totals };
  });
}

function unreadMessages(ctx: TRPCContext) {
  return withPortalClient(ctx, async (tx, viewer) => {
    const rows = await tx
      .select({
        id: messageThreads.id,
        subject: messageThreads.subject,
        unreadCount: count(messages.id),
        totalUnread: sql<number>`sum(count(${messages.id})) over ()`.mapWith(
          Number,
        ),
      })
      .from(messageThreads)
      .leftJoin(projects, ownedProject(viewer, messageThreads))
      .leftJoin(
        messageReadStates,
        and(
          eq(messageReadStates.orgId, messageThreads.orgId),
          eq(messageReadStates.threadId, messageThreads.id),
          eq(messageReadStates.userId, viewer.userId),
        ),
      )
      .innerJoin(
        messages,
        and(
          eq(messages.orgId, messageThreads.orgId),
          eq(messages.threadId, messageThreads.id),
          eq(messages.senderRole, "team"),
          ne(messages.senderId, viewer.userId),
          sql`${messages.createdAt} > coalesce(${messageReadStates.lastReadAt}, '-infinity'::timestamptz)`,
        ),
      )
      .where(
        and(
          eq(messageThreads.orgId, viewer.orgId),
          eq(messageThreads.clientId, viewer.clientId),
          or(
            isNull(messageThreads.projectId),
            eq(projects.orgId, viewer.orgId),
          ),
        ),
      )
      .groupBy(messageThreads.id)
      .orderBy(desc(messageThreads.lastMessageAt), desc(messageThreads.id))
      .limit(previewSize + 1);
    return {
      ...preview(
        rows.map(({ id, subject, unreadCount }) => ({
          id,
          subject,
          unreadCount,
        })),
      ),
      unreadCount: rows[0]?.totalUnread ?? 0,
    };
  });
}

function requiredChecklist(ctx: TRPCContext) {
  const items = onboardingChecklistItems;
  return withPortalClient(ctx, async (tx, viewer) =>
    preview(
      await tx
        .select({
          id: items.id,
          title: items.title,
          projectName: projects.name,
        })
        .from(items)
        .innerJoin(projects, ownedProject(viewer, items))
        .where(
          and(
            eq(items.orgId, viewer.orgId),
            eq(items.clientId, viewer.clientId),
            eq(items.required, true),
            eq(items.status, "pending"),
          ),
        )
        .orderBy(items.projectId, items.sortOrder, items.id)
        .limit(previewSize + 1),
    ),
  );
}

/** Read independent portal previews, preserving successful categories during a data failure. */
export async function getPortalAttention(ctx: TRPCContext) {
  const [files, contracts, invoices, messages, checklist] = await Promise.all([
    available(pendingFiles(ctx)),
    available(unsignedContracts(ctx)),
    available(unpaidInvoices(ctx)),
    available(unreadMessages(ctx)),
    available(requiredChecklist(ctx)),
  ]);
  return { files, contracts, invoices, messages, checklist };
}

export type AttentionData = Awaited<ReturnType<typeof getPortalAttention>>;
