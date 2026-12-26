import { outboundWebhookEvent } from "@/features/webhooks/server/events";
import { inngest } from "@/inngest/client";
import { paymentSucceededEvent } from "@/lib/stripe/webhook-events";
import {
  applyPaymentEvent,
  markPaymentNotificationSent,
} from "./payment-events";

export const handlePaymentSucceeded = inngest.createFunction(
  { id: "stripe-payment-succeeded", retries: 3 },
  { event: "stripe/payment.succeeded" },
  async ({ event, step }) => {
    const data = paymentSucceededEvent.safeParse(event.data);
    if (!data.success) {
      console.warn("[stripe-payment] Invalid succeeded event");
      return { ok: false, skipped: "invalid_payload" };
    }

    const result = await step.run("apply-payment", () =>
      applyPaymentEvent({ outcome: "succeeded", data: data.data }),
    );
    if ("skipped" in result) return { ok: true, skipped: result.skipped };

    const eventId = data.data.eventId;
    await step.sendEvent("notify-owner", {
      id: `stripe-payment-succeeded-notification:${eventId ?? event.id ?? data.data.paymentIntentId}`,
      name: "notifications/dispatch",
      data: result.notification,
    });
    await step.sendEvent(
      "dispatch-outbound-event",
      outboundWebhookEvent({
        type: "invoice.paid",
        orgId: result.notification.orgId,
        entityId: result.invoiceId,
        occurredAt: result.webhookOccurredAt,
        sourceId: eventId ?? event.id ?? data.data.paymentIntentId,
      }),
    );
    if (eventId) {
      await step.run("mark-notification-sent", () =>
        markPaymentNotificationSent(eventId),
      );
    }
    return { ok: true, invoiceId: result.invoiceId };
  },
);
