import type Stripe from "stripe";
import { stripe } from "./server";

/** A settling intent must stay linked to its invoice until Stripe resolves it. */
export function isSettlingPaymentIntent(intent: Stripe.PaymentIntent) {
  return (
    intent.status === "succeeded" ||
    intent.status === "processing" ||
    intent.status === "requires_capture"
  );
}

export class InvoicePaymentConflict extends Error {}

/** Retire an invoice's outstanding platform intent before changing its payable terms. */
export async function cancelInvoicePaymentIntent(
  intentId: string,
  getPaymentIntents: () => Pick<
    Stripe["paymentIntents"],
    "retrieve" | "cancel"
  > = () => stripe.paymentIntents,
) {
  try {
    const paymentIntents = getPaymentIntents();
    const intent = await paymentIntents.retrieve(intentId);
    if (isSettlingPaymentIntent(intent)) {
      throw new InvoicePaymentConflict(
        "This invoice has a payment in progress or already completed.",
      );
    }

    if (intent.status !== "canceled") {
      const canceled = await paymentIntents.cancel(intent.id);
      if (canceled.status !== "canceled") {
        throw new InvoicePaymentConflict(
          "The invoice payment could not be canceled.",
        );
      }
    }
  } catch (error) {
    if (error instanceof InvoicePaymentConflict) throw error;
    throw new InvoicePaymentConflict(
      "Could not verify or cancel the invoice payment. Please try again.",
    );
  }
}
