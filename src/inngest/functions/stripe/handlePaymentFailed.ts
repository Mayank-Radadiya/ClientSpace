import { inngest } from "@/inngest/client";
import { paymentFailedEvent } from "@/lib/stripe/webhook-events";
import {
  applyPaymentEvent,
  markPaymentNotificationSent,
} from "./payment-events";

export const handlePaymentFailed = inngest.createFunction(
  { id: "stripe-payment-failed", retries: 3 },
  { event: "stripe/payment.failed" },
  async ({ event, step }) => {
    const data = paymentFailedEvent.safeParse(event.data);
    if (!data.success) {
      console.warn("[stripe-payment] Invalid failed event");
      return { ok: false, skipped: "invalid_payload" };
    }

    const result = await step.run("apply-payment", () =>
      applyPaymentEvent({ outcome: "payment_failed", data: data.data }),
    );
    if ("skipped" in result) return { ok: true, skipped: result.skipped };

    const eventId = data.data.eventId;
    await step.sendEvent("notify-owner", {
      id: `stripe-payment-failed-notification:${eventId ?? event.id ?? data.data.paymentIntentId}`,
      name: "notifications/dispatch",
      data: result.notification,
    });
    if (eventId) {
      await step.run("mark-notification-sent", () =>
        markPaymentNotificationSent(eventId),
      );
    }
    return { ok: true, invoiceId: result.invoiceId };
  },
);
