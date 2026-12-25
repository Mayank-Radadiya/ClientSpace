import { handleStripeWebhook } from "@/features/billing/server/stripe-webhook";

/** Receive account updates signed by the Stripe Connect endpoint. */
export async function POST(request: Request) {
  return handleStripeWebhook(
    request,
    process.env.STRIPE_CONNECT_WEBHOOK_SECRET,
    "connect",
  );
}
