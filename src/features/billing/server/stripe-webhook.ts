import { getStripe } from "@/lib/stripe/server";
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

export type StripeWebhookScope = "platform" | "connect";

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
      const intent = event.data?.object;
      const data = paymentFailedEvent.safeParse({
        ...paymentEventData(intent, event),
        amount: intent?.amount,
        currency: intent?.currency,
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
async function receiveStripeEvent(
  event: Stripe.Event,
  scope: StripeWebhookScope,
) {
  if (!eventHeader.safeParse(event).success) return "invalid";
  const allowed =
    scope === "connect"
      ? event.type === "account.updated"
      : !event.account &&
        (event.type === "payment_intent.succeeded" ||
          event.type === "payment_intent.payment_failed");
  const job = allowed ? toInngestEvent(event) : undefined;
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

const MAX_BODY_BYTES = 512 * 1024;

async function readRawBody(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return Buffer.alloc(0);

  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks, bytes);
      bytes += value.byteLength;
      if (bytes > MAX_BODY_BYTES) {
        void reader.cancel().catch(() => {});
        return null;
      }
      if (value.byteLength > 0) chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}

/** Authenticate a scope's raw Stripe request before handing it off. */
export async function handleStripeWebhook(
  request: Request,
  secret: string | undefined,
  scope: StripeWebhookScope,
) {
  if (!secret?.trim()) {
    return Response.json({ error: "Webhook unavailable" }, { status: 503 });
  }
  const signature = request.headers.get("stripe-signature");
  if (!signature) {
    return Response.json({ error: "Missing signature" }, { status: 400 });
  }
  if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) {
    return Response.json({ error: "Payload too large" }, { status: 413 });
  }

  let body;
  try {
    body = await readRawBody(request);
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }
  if (!body) {
    return Response.json({ error: "Payload too large" }, { status: 413 });
  }

  let stripe;
  try {
    stripe = getStripe();
  } catch {
    return Response.json({ error: "Webhook unavailable" }, { status: 503 });
  }
  let event;
  try {
    event = stripe.webhooks.constructEvent(body, signature, secret);
  } catch {
    return Response.json(
      { error: "Invalid signature or event" },
      { status: 400 },
    );
  }

  try {
    const result = await receiveStripeEvent(event, scope);
    switch (result) {
      case "invalid":
        return Response.json({ error: "Invalid event" }, { status: 400 });
      case "duplicate":
        return Response.json({ duplicate: true });
      case "ignored":
        return Response.json({ ignored: true });
      case "received":
        return Response.json({ received: true });
    }
  } catch {
    // Provider and database errors can include request data.
  }
  console.error("[stripe-webhook] Event handoff failed");
  return Response.json({ error: "Event handoff failed" }, { status: 500 });
}
