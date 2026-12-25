import { eq } from "drizzle-orm";
import type Stripe from "stripe";
import { z } from "zod";
import { withSystemRLS } from "@/db/createDrizzleClient";
import { stripeWebhookEvents } from "@/db/schema";
import { inngest } from "@/inngest/client";
import {
  accountUpdatedEvent,
  ENQUEUE_FAILED,
  ENQUEUE_PENDING,
  lockStripeReceipt,
  paymentFailedEvent,
  paymentSucceededEvent,
  stripeEventId,
  type StripeEventType,
} from "@/lib/stripe/webhook-events";

const eventHeader = z.object({
  id: stripeEventId,
  type: z
    .string()
    .max(100)
    .regex(/^[a-z][a-z0-9_.]+$/),
});

function paymentEventData(
  intent: Stripe.PaymentIntent | undefined,
  event: Stripe.Event,
) {
  return {
    eventId: event.id,
    stripeAccountId:
      event.account ?? intent?.transfer_data?.destination ?? undefined,
    paymentIntentId: intent?.id,
    invoiceId: intent?.metadata?.invoiceId ?? null,
  };
}

function toInngestEvent(event: Stripe.Event) {
  switch (event.type) {
    case "payment_intent.succeeded": {
      const intent = event.data?.object;
      const charge = intent?.latest_charge;
      const method =
        typeof charge === "object"
          ? charge?.payment_method_details?.type
          : undefined;
      const data = paymentSucceededEvent.safeParse({
        ...paymentEventData(intent, event),
        amount: intent?.amount_received,
        currency: intent?.currency,
        paymentMethod:
          method ??
          (intent?.payment_method_types?.length === 1
            ? intent.payment_method_types[0]
            : "unknown"),
      });
      return data.success
        ? { name: "stripe/payment.succeeded", data: data.data }
        : null;
    }
    case "payment_intent.payment_failed": {
      const data = paymentFailedEvent.safeParse({
        ...paymentEventData(event.data?.object, event),
        errorMessage: "Payment attempt failed.",
      });
      return data.success
        ? { name: "stripe/payment.failed", data: data.data }
        : null;
    }
    case "account.updated": {
      const account = event.data?.object;
      if (event.account && event.account !== account?.id) return null;
      const data = accountUpdatedEvent.safeParse({
        eventId: event.id,
        stripeAccountId: account?.id,
        chargesEnabled: account?.charges_enabled,
        payoutsEnabled: account?.payouts_enabled,
      });
      return data.success
        ? { name: "stripe/account.updated", data: data.data }
        : null;
    }
    default:
      return undefined;
  }
}

/** Persist the verified event receipt before handing the event off to Inngest. */
export async function receiveStripeEvent(event: Stripe.Event) {
  if (!eventHeader.safeParse(event).success) return "invalid";
  const job = toInngestEvent(event);
  if (job === undefined) {
    console.info("[stripe-webhook] Ignored event", event.type);
    return "ignored";
  }
  if (job === null) return "invalid";

  const eventId = event.id;
  const eventType = event.type as StripeEventType;
  await withSystemRLS(async (tx) => {
    await tx
      .insert(stripeWebhookEvents)
      .values({ eventId, eventType, lastError: ENQUEUE_PENDING })
      .onConflictDoNothing({ target: stripeWebhookEvents.eventId });
  });

  return withSystemRLS(async (tx) => {
    const receipt = await lockStripeReceipt(tx, eventId, eventType);
    if (!receipt) throw new Error("Stripe webhook receipt unavailable");
    if (
      receipt.lastError !== ENQUEUE_PENDING &&
      receipt.lastError !== ENQUEUE_FAILED
    ) {
      return "duplicate";
    }

    try {
      // A stable ID also covers a lost response after Inngest accepted the send.
      await inngest.send({ ...job, id: eventId });
    } catch {
      await tx
        .update(stripeWebhookEvents)
        .set({ status: "failed", lastError: ENQUEUE_FAILED })
        .where(eq(stripeWebhookEvents.eventId, eventId));
      return "failed";
    }

    await tx
      .update(stripeWebhookEvents)
      .set({ status: "received", lastError: null })
      .where(eq(stripeWebhookEvents.eventId, eventId));
    return "received";
  });
}
