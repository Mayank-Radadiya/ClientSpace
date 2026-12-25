import { and, eq, inArray, sql } from "drizzle-orm";
import type { z } from "zod";
import { withSystemRLS } from "@/db/createDrizzleClient";
import {
  activityLogs,
  invoices,
  organizations,
  stripeWebhookEvents,
} from "@/db/schema";
import { NOTIFICATION_EVENTS } from "@/features/notifications/events";
import type { NotificationPayload } from "@/lib/notifications/server";
import {
  canProcessStripeReceipt,
  finishStripeReceipt,
  lockStripeReceipt,
  type paymentFailedEvent,
  type paymentSucceededEvent,
} from "@/lib/stripe/webhook-events";

const NOTIFICATION_PENDING = "notification_enqueue_pending";

type PaymentEvent =
  | { outcome: "succeeded"; data: z.infer<typeof paymentSucceededEvent> }
  | { outcome: "payment_failed"; data: z.infer<typeof paymentFailedEvent> };

function paymentNotification(
  event: PaymentEvent,
  invoice: { orgId: string; number: number },
  ownerId: string,
): NotificationPayload {
  const base = {
    orgId: invoice.orgId,
    recipientUserId: ownerId,
    actionUrl: `${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/invoices`,
    actionLabel: "View invoices",
  };
  if (event.outcome === "succeeded") {
    const { paymentMethod, currency } = event.data;
    return {
      ...base,
      type: NOTIFICATION_EVENTS.INVOICE_PAID,
      title: `Payment received — Invoice #${invoice.number}`,
      body:
        paymentMethod === "unknown"
          ? `Your client paid Invoice #${invoice.number}.`
          : `Your client paid Invoice #${invoice.number} via ${paymentMethod}.`,
      metadata: { invoiceNumber: invoice.number, paymentMethod, currency },
    };
  }
  return {
    ...base,
    type: NOTIFICATION_EVENTS.INVOICE_OVERDUE,
    title: `Payment failed — Invoice #${invoice.number}`,
    body: `A payment attempt for Invoice #${invoice.number} was unsuccessful.`,
    metadata: { invoiceNumber: invoice.number },
  };
}

/** Reconcile and apply a Stripe payment outcome with its activity and receipt. */
export async function applyPaymentEvent(event: PaymentEvent) {
  const { eventId, invoiceId, paymentIntentId, stripeAccountId } = event.data;
  return withSystemRLS(async (tx) => {
    const receipt = eventId
      ? await lockStripeReceipt(tx, eventId, `payment_intent.${event.outcome}`)
      : undefined;
    // The receipt doubles as an outbox marker if Inngest loses the step response
    // after the database has already committed the invoice and its activity.
    const resumeNotification =
      receipt?.status === "processed" &&
      receipt.lastError === NOTIFICATION_PENDING;
    if (eventId && !resumeNotification && !canProcessStripeReceipt(receipt)) {
      return { skipped: "receipt_already_handled" };
    }

    const [invoice] = await tx
      .select({
        id: invoices.id,
        orgId: invoices.orgId,
        number: invoices.number,
        status: invoices.status,
        amountCents: invoices.amountCents,
        currency: invoices.currency,
        stripePaymentIntentId: invoices.stripePaymentIntentId,
      })
      .from(invoices)
      .where(
        resumeNotification && receipt.invoiceId && receipt.orgId
          ? and(
              eq(invoices.id, receipt.invoiceId),
              eq(invoices.orgId, receipt.orgId),
            )
          : invoiceId
            ? eq(invoices.id, invoiceId)
            : eq(invoices.stripePaymentIntentId, paymentIntentId),
      )
      .for("update");

    if (!invoice) {
      await finishStripeReceipt(
        tx,
        eventId,
        resumeNotification ? "processed" : "ignored",
        {
          lastError: "invoice_not_found",
        },
      );
      return { skipped: "invoice_not_found" };
    }

    const references = { invoiceId: invoice.id, orgId: invoice.orgId };
    const org = await tx.query.organizations.findFirst({
      where: eq(organizations.id, invoice.orgId),
      columns: { ownerId: true, stripeAccountId: true },
    });
    if (
      !org ||
      (!resumeNotification &&
        stripeAccountId &&
        stripeAccountId !== org.stripeAccountId)
    ) {
      await finishStripeReceipt(
        tx,
        eventId,
        resumeNotification ? "processed" : "failed",
        {
          ...references,
          lastError: "connected_account_mismatch",
        },
      );
      console.warn("[stripe-payment] Connected account mismatch");
      return { skipped: "connected_account_mismatch" };
    }
    if (resumeNotification) {
      return {
        invoiceId: invoice.id,
        notification: paymentNotification(event, invoice, org.ownerId),
      };
    }

    if (invoice.stripePaymentIntentId !== paymentIntentId) {
      await finishStripeReceipt(
        tx,
        eventId,
        event.outcome === "succeeded" ? "failed" : "ignored",
        {
          ...references,
          lastError: "not_current_payment_intent",
        },
      );
      if (event.outcome === "succeeded")
        console.warn(
          "[stripe-payment] Settlement for a superseded payment intent",
        );
      return { skipped: "not_current_payment_intent" };
    }

    if (
      event.data.amount !== invoice.amountCents ||
      event.data.currency !== invoice.currency.toLowerCase()
    ) {
      await finishStripeReceipt(tx, eventId, "failed", {
        ...references,
        lastError: "payment_total_mismatch",
      });
      console.warn("[stripe-payment] Invoice total or currency mismatch");
      return { skipped: "payment_total_mismatch" };
    }

    const now = new Date();
    const [transition] = await tx
      .update(invoices)
      .set(
        event.outcome === "succeeded"
          ? {
              status: "paid",
              paidAt: now,
              paymentMethod: event.data.paymentMethod,
              updatedAt: now,
            }
          : { status: "sent", updatedAt: now },
      )
      .where(
        and(
          eq(invoices.id, invoice.id),
          eq(invoices.orgId, invoice.orgId),
          eq(invoices.stripePaymentIntentId, paymentIntentId),
          event.outcome === "succeeded"
            ? inArray(invoices.status, ["sent", "overdue"])
            : eq(invoices.status, "overdue"),
        ),
      )
      .returning({ id: invoices.id });
    if (!transition) {
      await finishStripeReceipt(tx, eventId, "ignored", references);
      return { skipped: "invoice_not_payable" };
    }

    const eventType =
      event.outcome === "succeeded" ? "invoice.paid" : "invoice.payment_failed";
    const metadata =
      eventType === "invoice.paid"
        ? { event: eventType, invoiceNumber: invoice.number }
        : {
            event: eventType,
            invoiceNumber: invoice.number,
            amountCents: invoice.amountCents,
          };
    await tx.insert(activityLogs).values({
      orgId: invoice.orgId,
      actorId: org.ownerId,
      eventType,
      // The activity union predates payment failure. Pass the known shape as JSONB
      // to keep the stored discriminator aligned with the event.
      metadata: sql`${JSON.stringify(metadata)}::jsonb`,
    });
    await finishStripeReceipt(tx, eventId, "processed", {
      ...references,
      lastError: NOTIFICATION_PENDING,
    });
    return {
      invoiceId: invoice.id,
      notification: paymentNotification(event, invoice, org.ownerId),
    };
  });
}

/** Queue a failure only while the current invoice is still awaiting payment. */
export async function sendFailureNotificationIfUnpaid(
  invoiceId: string,
  orgId: string,
  paymentIntentId: string,
  send: () => Promise<unknown>,
) {
  return withSystemRLS(async (tx) => {
    const [invoice] = await tx
      .select({
        status: invoices.status,
        intentId: invoices.stripePaymentIntentId,
      })
      .from(invoices)
      .where(and(eq(invoices.id, invoiceId), eq(invoices.orgId, orgId)))
      .for("update");

    if (
      !invoice ||
      (invoice.status !== "sent" && invoice.status !== "overdue") ||
      invoice.intentId !== paymentIntentId
    ) {
      return false;
    }
    // Keep the invoice locked until enqueue acknowledges the event so a paid
    // transition cannot slip between this recheck and the send.
    await send();
    return true;
  });
}

/** Clear the durable notification marker after Inngest acknowledges the send. */
export async function markPaymentNotificationSent(eventId: string) {
  await withSystemRLS(async (tx) => {
    await tx
      .update(stripeWebhookEvents)
      .set({ lastError: null })
      .where(
        and(
          eq(stripeWebhookEvents.eventId, eventId),
          eq(stripeWebhookEvents.status, "processed"),
          eq(stripeWebhookEvents.lastError, NOTIFICATION_PENDING),
        ),
      );
  });
}
