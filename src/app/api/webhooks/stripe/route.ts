import { handleStripeWebhook } from "@/features/billing/server/stripe-webhook";

/** Receive Stripe's platform destination-charge events. */
export async function POST(request: Request) {
  return handleStripeWebhook(
    request,
    process.env.STRIPE_WEBHOOK_SECRET,
    "platform",
  );
}
