import { receiveStripeEvent } from "@/features/billing/server/stripe-webhook";
import { getStripe } from "@/lib/stripe/server";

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

/** Authenticate Stripe's raw request before persisting and dispatching it. */
export async function POST(request: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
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
    const result = await receiveStripeEvent(event);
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
