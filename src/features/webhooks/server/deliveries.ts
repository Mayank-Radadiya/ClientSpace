import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, inArray, isNull, lte, sql } from "drizzle-orm";
import { withRLS, withSystemRLS } from "@/db/createDrizzleClient";
import type { SessionContext } from "@/db/rls";
import {
  webhookDeliveries as delivery,
  webhookSubscriptions as subscription,
} from "@/db/schema";
import { restoreWebhookEvent, type WebhookEvent } from "./events";
import { decryptSigningSecret, signWebhook } from "./secrets";
import { requireWebhookAdmin } from "./subscriptions";
import { deliveryErrorMessages, postOutboundWebhook } from "./transport";

export type DeliveryRef = { id: string; orgId: string };
const retryDelays = [60_000, 120_000, 240_000, 480_000];
const safeErrors = new Set(Object.values(deliveryErrorMessages));
const deliveryRef = { id: delivery.id, orgId: delivery.orgId };

function scope(ref: DeliveryRef) {
  return and(eq(delivery.id, ref.id), eq(delivery.orgId, ref.orgId));
}

function due(now: Date) {
  return and(
    inArray(delivery.status, ["pending", "failed"]),
    lte(delivery.nextRetryAt, now),
  );
}

/** Materialize a pending delivery once per matching subscription and event. */
export async function queueDeliveries(event: WebhookEvent, now = new Date()) {
  return withSystemRLS(async (tx) => {
    const subscriptions = await tx
      .select({ id: subscription.id })
      .from(subscription)
      .where(
        and(
          eq(subscription.orgId, event.orgId),
          eq(subscription.active, true),
          lte(subscription.createdAt, new Date(event.occurredAt)),
          sql`${subscription.eventsJson} @> ${JSON.stringify([event.type])}::jsonb`,
        ),
      );
    const inserted: DeliveryRef[] = [];
    for (let offset = 0; offset < subscriptions.length; offset += 100) {
      const rows = await tx
        .insert(delivery)
        .values(
          subscriptions.slice(offset, offset + 100).map(({ id }) => ({
            orgId: event.orgId,
            subscriptionId: id,
            eventId: event.id,
            eventType: event.type,
            createdAt: now,
            nextRetryAt: now,
          })),
        )
        .onConflictDoNothing({
          target: [delivery.subscriptionId, delivery.eventId],
        })
        .returning(deliveryRef);
      inserted.push(...rows);
    }
    return inserted;
  });
}

/** Find a bounded batch of eligible retries from the queue index. */
export async function findDueDeliveries(now = new Date()) {
  return withSystemRLS((tx) =>
    tx
      .select(deliveryRef)
      .from(delivery)
      .where(due(now))
      .orderBy(asc(delivery.nextRetryAt), asc(delivery.id))
      .limit(100),
  );
}

/** Send one attempt and persist its result under the same per-delivery row lock. */
export async function attemptDelivery(ref: DeliveryRef, now = new Date()) {
  return withSystemRLS(async (tx) => {
    const [row] = await tx
      .select({
        eventId: delivery.eventId,
        eventType: delivery.eventType,
        status: delivery.status,
        attemptCount: delivery.attemptCount,
        lastError: delivery.lastError,
        subscriptionId: subscription.id,
        url: subscription.url,
        active: subscription.active,
        ciphertext: subscription.signingSecretCiphertext,
      })
      .from(delivery)
      .innerJoin(
        subscription,
        and(
          eq(subscription.orgId, delivery.orgId),
          eq(subscription.id, delivery.subscriptionId),
        ),
      )
      .where(and(scope(ref), due(now)))
      .for("update", { of: delivery, skipLocked: true });
    if (!row) return "skipped";

    const event = restoreWebhookEvent(ref.orgId, row.eventType, row.eventId);
    const reject = async (error: keyof typeof deliveryErrorMessages) => {
      await tx
        .update(delivery)
        .set({
          status: "failed",
          responseStatus: null,
          lastError: deliveryErrorMessages[error],
          nextRetryAt: null,
        })
        .where(scope(ref));
      return "failed";
    };
    if (!row.active) return reject("inactive_subscription");
    if (!event) return reject("invalid_event");

    let secret: string;
    try {
      secret = decryptSigningSecret(row.ciphertext, {
        orgId: ref.orgId,
        subscriptionId: row.subscriptionId,
      });
    } catch {
      return reject("unavailable_secret");
    }
    const body = JSON.stringify(event);
    const result = await postOutboundWebhook(row.url, body, {
      "X-ClientSpace-Signature": signWebhook(
        secret,
        body,
        Math.floor(now.getTime() / 1000),
      ),
      "X-ClientSpace-Event": event.type,
      "X-ClientSpace-Delivery": event.id,
    });

    // A pending row with a prior error was explicitly queued by an admin.
    const manual = row.status === "pending" && row.lastError !== null;
    const delay =
      result.error && result.retryable && !manual
        ? retryDelays[row.attemptCount]
        : undefined;
    await tx
      .update(delivery)
      .set({
        attemptCount: row.attemptCount + 1,
        status: result.error ? "failed" : "delivered",
        responseStatus: result.status,
        lastError: result.error ? deliveryErrorMessages[result.error] : null,
        nextRetryAt: delay ? new Date(now.getTime() + delay) : null,
        deliveredAt: result.error ? null : now,
      })
      .where(scope(ref));
    return result.error ? "failed" : "delivered";
  });
}

/** List redacted delivery history from the organization's authenticated transaction. */
export async function listDeliveries(
  ctx: SessionContext,
  subscriptionId: string,
  cursor?: string,
) {
  const size = 20;
  const rows = await withRLS(ctx, (tx) =>
    tx
      .select({
        id: delivery.id,
        eventType: delivery.eventType,
        status: delivery.status,
        attemptCount: delivery.attemptCount,
        responseStatus: delivery.responseStatus,
        lastError: delivery.lastError,
        nextRetryAt: delivery.nextRetryAt,
        deliveredAt: delivery.deliveredAt,
        createdAt: delivery.createdAt,
      })
      .from(delivery)
      .where(
        and(
          eq(delivery.orgId, ctx.orgId),
          eq(delivery.subscriptionId, subscriptionId),
          cursor
            ? sql`(${delivery.createdAt}, ${delivery.id}) <
      (select wd.created_at, wd.id from webhook_deliveries wd
       where wd.id = ${cursor} and wd.org_id = ${ctx.orgId}
         and wd.subscription_id = ${subscriptionId})`
            : undefined,
        ),
      )
      .orderBy(desc(delivery.createdAt), desc(delivery.id))
      .limit(size + 1),
  );
  const items = rows.slice(0, size).map((row) => ({
    ...row,
    lastError:
      row.lastError && !safeErrors.has(row.lastError)
        ? "Delivery failed"
        : row.lastError,
  }));
  const last = items.at(-1);
  return {
    items,
    nextCursor: rows.length > size && last ? last.id : null,
  };
}

/** Requeue a terminal delivery once after verifying its tenant, subscription and current admin. */
export async function queueManualRetry(ctx: SessionContext, id: string) {
  return withSystemRLS(async (tx) => {
    await requireWebhookAdmin(tx, ctx);
    const [row] = await tx
      .select({
        eventId: delivery.eventId,
        eventType: delivery.eventType,
        active: subscription.active,
      })
      .from(delivery)
      .innerJoin(
        subscription,
        and(
          eq(subscription.orgId, delivery.orgId),
          eq(subscription.id, delivery.subscriptionId),
        ),
      )
      .where(scope({ orgId: ctx.orgId, id }));
    if (!row) throw new TRPCError({ code: "NOT_FOUND" });
    if (
      !row.active ||
      !restoreWebhookEvent(ctx.orgId, row.eventType, row.eventId)
    ) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "This delivery cannot be retried.",
      });
    }
    const [updated] = await tx
      .update(delivery)
      .set({
        status: "pending",
        nextRetryAt: new Date(),
        lastError: sql`coalesce(${delivery.lastError}, 'Delivery failed')`,
      })
      .where(
        and(
          scope({ orgId: ctx.orgId, id }),
          eq(delivery.status, "failed"),
          isNull(delivery.nextRetryAt),
        ),
      )
      .returning({ id: delivery.id });
    if (!updated)
      throw new TRPCError({
        code: "CONFLICT",
        message: "This delivery is already queued or completed.",
      });
    return { ok: true };
  });
}
