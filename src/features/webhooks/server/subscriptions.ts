import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, asc, eq, gt, inArray } from "drizzle-orm";
import { withRLS, withSystemRLS } from "@/db/createDrizzleClient";
import type { SessionContext, TransactionScope } from "@/db/rls";
import { orgMemberships, webhookSubscriptions } from "@/db/schema";
import type { WebhookEventType } from "../events";
import { createSigningSecret } from "./secrets";

const subscription = webhookSubscriptions;
const metadata = {
  id: subscription.id,
  url: subscription.url,
  events: subscription.eventsJson,
  secretPrefix: subscription.secretPrefix,
  active: subscription.active,
  createdAt: subscription.createdAt,
};

function scope(ctx: SessionContext, id: string) {
  return and(eq(subscription.orgId, ctx.orgId), eq(subscription.id, id));
}

/** Check a current membership inside a scoped service transaction before its privileged write. */
export async function requireWebhookAdmin(
  tx: TransactionScope,
  ctx: SessionContext,
) {
  const [membership] = await tx
    .select({ role: orgMemberships.role })
    .from(orgMemberships)
    .where(
      and(
        eq(orgMemberships.orgId, ctx.orgId),
        eq(orgMemberships.userId, ctx.userId),
        inArray(orgMemberships.role, ["owner", "admin"]),
      ),
    )
    .for("share");
  if (!membership) throw new TRPCError({ code: "FORBIDDEN" });
}

/** List the metadata columns permitted by the authenticated role. */
export async function listSubscriptions(ctx: SessionContext, cursor?: string) {
  const size = 20;
  const rows = await withRLS(ctx, (tx) =>
    tx
      .select(metadata)
      .from(subscription)
      .where(
        and(
          eq(subscription.orgId, ctx.orgId),
          cursor ? gt(subscription.id, cursor) : undefined,
        ),
      )
      .orderBy(asc(subscription.id))
      .limit(size + 1),
  );
  return {
    items: rows.slice(0, size),
    nextCursor: rows.length > size ? rows[size - 1]!.id : null,
  };
}

/** Create a tenant-bound signing secret and return its plaintext with the initial metadata. */
export async function createSubscription(
  ctx: SessionContext,
  input: { url: string; events: WebhookEventType[] },
) {
  // Authenticated INSERT cannot set the preallocated ID needed to bind the ciphertext.
  const id = randomUUID();
  const signing = createSigningSecret({ orgId: ctx.orgId, subscriptionId: id });
  const [row] = await withSystemRLS(async (tx) => {
    await requireWebhookAdmin(tx, ctx);
    return tx
      .insert(subscription)
      .values({
        id,
        orgId: ctx.orgId,
        createdBy: ctx.userId,
        url: input.url,
        eventsJson: input.events,
        secretPrefix: signing.prefix,
        signingSecretCiphertext: signing.ciphertext,
      })
      .returning(metadata);
  });
  if (!row) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
  return { subscription: row, secret: signing.secret };
}

/** Replace the secret on a subscription owned by the active organization. */
export async function rotateSubscription(ctx: SessionContext, id: string) {
  return withSystemRLS(async (tx) => {
    await requireWebhookAdmin(tx, ctx);
    const signing = createSigningSecret({
      orgId: ctx.orgId,
      subscriptionId: id,
    });
    const [row] = await tx
      .update(subscription)
      .set({
        secretPrefix: signing.prefix,
        signingSecretCiphertext: signing.ciphertext,
        updatedAt: new Date(),
      })
      .where(scope(ctx, id))
      .returning(metadata);
    if (!row) throw new TRPCError({ code: "NOT_FOUND" });
    return { subscription: row, secret: signing.secret };
  });
}

/** Update the active flag under the organization's authenticated row policies. */
export async function toggleSubscription(
  ctx: SessionContext,
  id: string,
  active: boolean,
) {
  const [row] = await withRLS(ctx, (tx) =>
    tx
      .update(subscription)
      .set({ active, updatedAt: new Date() })
      .where(scope(ctx, id))
      .returning({ id: subscription.id }),
  );
  if (!row) throw new TRPCError({ code: "NOT_FOUND" });
  return { ok: true };
}

/** Delete a subscription and its history under the organization's authenticated row policies. */
export async function removeSubscription(ctx: SessionContext, id: string) {
  const [row] = await withRLS(ctx, (tx) =>
    tx
      .delete(subscription)
      .where(scope(ctx, id))
      .returning({ id: subscription.id }),
  );
  if (!row) throw new TRPCError({ code: "NOT_FOUND" });
  return { ok: true };
}
