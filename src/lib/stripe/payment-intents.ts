import type Stripe from "stripe";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { withSystemRLS } from "@/db/createDrizzleClient";
import type { TransactionScope } from "@/db/rls";
import { invoices } from "@/db/schema";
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

/** Verify every intent can be retired before canceling any of them. */
export async function cancelInvoicePaymentIntents(
  intentIds: readonly string[],
  getPaymentIntents: () => Pick<
    Stripe["paymentIntents"],
    "retrieve" | "cancel"
  > = () => stripe.paymentIntents,
) {
  if (!intentIds.length) return;

  try {
    const paymentIntents = getPaymentIntents();
    const activeIds = [];
    for (const id of new Set(intentIds)) {
      const intent = await paymentIntents.retrieve(id);
      if (isSettlingPaymentIntent(intent)) {
        throw new InvoicePaymentConflict(
          "This invoice has a payment in progress or already completed.",
        );
      }
      if (intent.status !== "canceled") activeIds.push(intent.id);
    }

    for (const id of activeIds) {
      const canceled = await paymentIntents.cancel(id);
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

export const invoicePaymentScope = z.object({
  orgId: z.uuid(),
  invoiceId: z.uuid(),
  paymentIntentId: z
    .string()
    .max(255)
    .regex(/^pi_[a-zA-Z0-9_]+$/),
});

export type InvoicePaymentScope = z.infer<typeof invoicePaymentScope>;

/** Run notification work under a lock on the unpaid invoice and current intent. */
export async function withUnpaidInvoicePayment<T>(
  scope: InvoicePaymentScope,
  send: (tx: TransactionScope) => Promise<T>,
): Promise<T | null> {
  return withSystemRLS(async (tx) => {
    const [invoice] = await tx
      .select({
        status: invoices.status,
        intentId: invoices.stripePaymentIntentId,
      })
      .from(invoices)
      .where(
        and(eq(invoices.id, scope.invoiceId), eq(invoices.orgId, scope.orgId)),
      )
      .for("update");

    if (
      !invoice ||
      (invoice.status !== "sent" && invoice.status !== "overdue") ||
      invoice.intentId !== scope.paymentIntentId
    ) {
      return null;
    }
    // Do not release the lock between the fresh status check and the send.
    return send(tx);
  });
}
