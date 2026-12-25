import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { TransactionScope } from "@/db/rls";
import { stripeWebhookEvents } from "@/db/schema";

export const stripeEventId = z
  .string()
  .max(255)
  .regex(/^evt_[a-zA-Z0-9_]+$/);
export const stripeAccountId = z
  .string()
  .max(255)
  .regex(/^acct_[a-zA-Z0-9_]+$/);

const paymentEvent = z.object({
  eventId: stripeEventId.optional(),
  stripeAccountId: stripeAccountId.optional(),
  paymentIntentId: z
    .string()
    .max(255)
    .regex(/^pi_[a-zA-Z0-9_]+$/),
  invoiceId: z.uuid().nullable(),
  amount: z.number().int().nonnegative(),
  currency: z
    .string()
    .regex(/^[a-zA-Z]{3}$/)
    .transform((value) => value.toLowerCase()),
});

export const paymentSucceededEvent = paymentEvent.extend({
  paymentMethod: z
    .string()
    .max(64)
    .regex(/^[a-z0-9_]+$/),
});

export const paymentFailedEvent = paymentEvent.extend({
  errorMessage: z.string().max(500),
});

export const accountUpdatedEvent = z.object({
  eventId: stripeEventId.optional(),
  stripeAccountId,
  chargesEnabled: z.boolean(),
  payoutsEnabled: z.boolean(),
});

export type StripeEventType =
  | "payment_intent.succeeded"
  | "payment_intent.payment_failed"
  | "account.updated";

export const ENQUEUE_PENDING = "inngest_enqueue_pending";
export const ENQUEUE_FAILED = "inngest_enqueue_failed";

type Receipt = typeof stripeWebhookEvents.$inferSelect;

/** Lock only the verified event's receipt so its handoff and processing serialize. */
export async function lockStripeReceipt(
  tx: TransactionScope,
  eventId: string,
  eventType: StripeEventType,
) {
  const [receipt] = await tx
    .select()
    .from(stripeWebhookEvents)
    .where(
      and(
        eq(stripeWebhookEvents.eventId, eventId),
        eq(stripeWebhookEvents.eventType, eventType),
      ),
    )
    .for("update");
  return receipt;
}

/** Record a worker outcome in the same transaction as any business transition. */
export async function finishStripeReceipt(
  tx: TransactionScope,
  eventId: string | undefined,
  status: "processed" | "ignored" | "failed",
  details: Partial<Pick<Receipt, "invoiceId" | "orgId" | "lastError">> = {},
) {
  if (!eventId) return;
  await tx
    .update(stripeWebhookEvents)
    .set({ status, lastError: null, processedAt: new Date(), ...details })
    .where(eq(stripeWebhookEvents.eventId, eventId));
}

/** Allow a worker to handle accepted sends whose HTTP acknowledgement was lost. */
export function canProcessStripeReceipt(receipt: Receipt | undefined) {
  return (
    receipt?.status === "received" ||
    (receipt?.status === "failed" && receipt.lastError === ENQUEUE_FAILED)
  );
}
