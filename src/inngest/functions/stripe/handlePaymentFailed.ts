import { outboundWebhookEvent } from "@/features/webhooks/server/events";
import { inngest } from "@/inngest/client";
import { withUnpaidInvoicePayment } from "@/lib/stripe/payment-intents";
import type { NotificationPayload } from "@/inngest/notifications/server";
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
    const paymentFailure = {
      invoiceId: result.invoiceId,
      paymentIntentId: data.data.paymentIntentId,
    };
    const notification: NotificationPayload = {
      ...result.notification,
      paymentFailure,
    };
    const sent = await step.run("notify-unpaid-invoice", () =>
      withUnpaidInvoicePayment(
        { orgId: notification.orgId, ...paymentFailure },
        () =>
          inngest.send({
            id: `stripe-payment-failed-notification:${eventId ?? event.id ?? data.data.paymentIntentId}`,
            name: "notifications/dispatch",
            data: notification,
          }),
      ),
    );
    // Subscribers still receive the historical failure if the invoice changed after commit.
    const outbound = outboundWebhookEvent({
      type: "invoice.payment_failed",
      orgId: notification.orgId,
      entityId: result.invoiceId,
      occurredAt: result.webhookOccurredAt,
      sourceId: eventId ?? event.id ?? data.data.paymentIntentId,
    });
    await step.sendEvent("dispatch-outbound-event", {
      ...outbound,
      data: {
        ...outbound.data,
        slackPaymentIntentId: paymentFailure.paymentIntentId,
      },
    });
    if (eventId) {
      await step.run("mark-notification-sent", () =>
        markPaymentNotificationSent(eventId),
      );
    }
    return sent
      ? { ok: true, invoiceId: result.invoiceId }
      : { ok: true, skipped: "invoice_no_longer_payable" };
  },
);
