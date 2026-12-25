import { inngest } from "@/inngest/client";
import { paymentFailedEvent } from "@/lib/stripe/webhook-events";
import {
  applyPaymentEvent,
  markPaymentNotificationSent,
  sendFailureNotificationIfUnpaid,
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
    const sent = await step.run("notify-unpaid-invoice", () =>
      sendFailureNotificationIfUnpaid(
        result.invoiceId,
        result.notification.orgId,
        data.data.paymentIntentId,
        () =>
          inngest.send({
            id: `stripe-payment-failed-notification:${eventId ?? event.id ?? data.data.paymentIntentId}`,
            name: "notifications/dispatch",
            data: result.notification,
          }),
      ),
    );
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
