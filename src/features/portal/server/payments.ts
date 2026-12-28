import { createHash } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, eq, ne } from "drizzle-orm";
import Stripe from "stripe";
import { withRLS, withSystemRLS } from "@/db/createDrizzleClient";
import { invoices, organizations } from "@/db/schema";
import { stripe } from "@/lib/stripe/server";
import { isSettlingPaymentIntent } from "@/lib/stripe/payment-intents";

async function retrievePlatformIntent(id: string) {
  try {
    // Destination charges are created and retrieved on the platform account.
    return await stripe.paymentIntents.retrieve(id);
  } catch (error) {
    if (
      error instanceof Stripe.errors.StripeInvalidRequestError &&
      error.code === "resource_missing"
    ) {
      return null;
    }
    throw new TRPCError({
      code: "BAD_GATEWAY",
      message: "Could not verify the current payment. Please try again.",
    });
  }
}

/** Check settlement for an invoice already scoped to the portal client. */
export async function getInvoicePaymentStatus(
  userId: string,
  client: { id: string; orgId: string },
  invoiceId: string,
) {
  const invoice = await withRLS({ userId, orgId: client.orgId }, (tx) =>
    tx.query.invoices.findFirst({
      where: and(
        eq(invoices.id, invoiceId),
        eq(invoices.orgId, client.orgId),
        eq(invoices.clientId, client.id),
        ne(invoices.status, "draft"),
      ),
      columns: { id: true, status: true, stripePaymentIntentId: true },
    }),
  );
  if (!invoice)
    throw new TRPCError({ code: "NOT_FOUND", message: "Invoice not found." });
  if (invoice.status === "paid") return "paid";
  if (!invoice.stripePaymentIntentId) return "failed";

  const intent = await retrievePlatformIntent(invoice.stripePaymentIntentId);
  if (
    !intent ||
    intent.metadata?.invoiceId !== invoice.id ||
    intent.metadata?.clientId !== client.id ||
    intent.metadata?.orgId !== client.orgId
  ) {
    return "unavailable";
  }
  if (isSettlingPaymentIntent(intent)) return "settling";
  if (
    intent.status === "requires_payment_method" ||
    intent.status === "canceled" ||
    intent.status === "requires_action"
  )
    return "failed";
  return "unavailable";
}

/** Get a payable platform PaymentIntent for the portal client's current invoice. */
export async function createInvoicePaymentIntent({
  userId,
  client,
  invoiceId,
}: {
  userId: string;
  client: { id: string; orgId: string };
  invoiceId: string;
}) {
  const visibleInvoice = await withRLS({ userId, orgId: client.orgId }, (tx) =>
    tx.query.invoices.findFirst({
      where: and(
        eq(invoices.id, invoiceId),
        eq(invoices.orgId, client.orgId),
        ne(invoices.status, "draft"),
      ),
      columns: { clientId: true },
    }),
  ).catch(() => {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Could not verify the invoice. Please try again.",
    });
  });
  if (!visibleInvoice) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Invoice not found." });
  }
  if (visibleInvoice.clientId !== client.id) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "You do not have access to this invoice.",
    });
  }

  // Client RLS grants invoice reads but reserves updates for the agency team.
  // Lock the exact authorized invoice so concurrent edits or requests cannot race replacement.
  const paymentInvoice = and(
    eq(invoices.id, invoiceId),
    eq(invoices.orgId, client.orgId),
    eq(invoices.clientId, client.id),
    ne(invoices.status, "draft"),
  );
  return withSystemRLS(async (tx) => {
    const [invoice] = await tx
      .select({
        id: invoices.id,
        number: invoices.number,
        updatedAt: invoices.updatedAt,
        status: invoices.status,
        amountCents: invoices.amountCents,
        currency: invoices.currency,
        stripePaymentIntentId: invoices.stripePaymentIntentId,
      })
      .from(invoices)
      .where(paymentInvoice)
      .for("update");

    if (!invoice) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Invoice not found." });
    }
    if (invoice.status !== "sent" && invoice.status !== "overdue") {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message:
          invoice.status === "paid"
            ? "This invoice has already been paid."
            : "This invoice is not payable.",
      });
    }

    const org = await tx.query.organizations.findFirst({
      where: eq(organizations.id, client.orgId),
      columns: { stripeAccountId: true, stripeOnboardingComplete: true },
    });
    if (!org?.stripeAccountId || !org.stripeOnboardingComplete) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "This organization has not connected a payment account yet.",
      });
    }

    const publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
    if (!publishableKey) {
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "Stripe is not configured on this server.",
      });
    }

    const amount = invoice.amountCents;
    const currency = invoice.currency.toLowerCase();
    const accountId = org.stripeAccountId;
    const existing = invoice.stripePaymentIntentId
      ? await retrievePlatformIntent(invoice.stripePaymentIntentId)
      : null;
    if (existing && isSettlingPaymentIntent(existing)) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "A payment is already being processed for this invoice.",
      });
    }

    if (existing && existing.status !== "canceled") {
      const onBehalfOf =
        typeof existing.on_behalf_of === "string"
          ? existing.on_behalf_of
          : existing.on_behalf_of?.id;
      if (
        existing.amount === amount &&
        existing.currency === currency &&
        existing.metadata?.clientId === client.id &&
        existing.metadata?.orgId === client.orgId &&
        existing.metadata?.invoiceId === invoice.id &&
        onBehalfOf === accountId &&
        existing.transfer_data?.destination === accountId &&
        existing.client_secret
      ) {
        return {
          clientSecret: existing.client_secret,
          publishableKey,
          amount,
          currency,
        };
      }

      try {
        await stripe.paymentIntents.cancel(existing.id);
      } catch {
        throw new TRPCError({
          code: "CONFLICT",
          message:
            "The existing payment could not be replaced. Please refresh the invoice.",
        });
      }
    }

    // Include the full create payload and invoice revision so a rollback or a
    // later edit cannot replay a cached Stripe response for earlier terms.
    const params = {
      amount,
      currency,
      on_behalf_of: accountId,
      transfer_data: { destination: accountId },
      metadata: {
        invoiceId: invoice.id,
        invoiceNumber: String(invoice.number),
        orgId: client.orgId,
        clientId: client.id,
      },
      automatic_payment_methods: { enabled: true },
    };
    const identity = createHash("sha256")
      .update(
        JSON.stringify([
          params,
          invoice.updatedAt,
          invoice.stripePaymentIntentId,
        ]),
      )
      .digest("hex");
    const idempotencyKey = `invoice:${invoice.id}:v2:${identity}`;
    let intent;
    try {
      intent = await stripe.paymentIntents.create(params, { idempotencyKey });
    } catch {
      throw new TRPCError({
        code: "BAD_GATEWAY",
        message: "Could not start a payment. Please try again.",
      });
    }
    if (
      !intent.client_secret ||
      intent.status === "canceled" ||
      isSettlingPaymentIntent(intent)
    ) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "The payment is no longer available.",
      });
    }

    const [updated] = await tx
      .update(invoices)
      .set({ stripePaymentIntentId: intent.id })
      .where(paymentInvoice)
      .returning({ id: invoices.id });
    if (!updated) throw new Error("Payment intent could not be recorded");

    return {
      clientSecret: intent.client_secret,
      publishableKey,
      amount,
      currency,
    };
  }).catch((error: unknown) => {
    if (error instanceof TRPCError) throw error;
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Could not save the payment. Please try again.",
    });
  });
}
