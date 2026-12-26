import { TRPCError } from "@trpc/server";
import { stripe } from "@/lib/stripe/server";
import { withBillingOrganization } from "./organization";

/** Reject missing or foreign provider ownership before exposing account data. */
export async function verifyConnectAccount(accountId: string, orgId: string) {
  const account = await stripe.accounts.retrieve(accountId);
  if (account.id !== accountId || account.metadata?.orgId !== orgId) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message:
        "Stripe account ownership could not be verified. Contact support.",
    });
  }
  return account;
}

/** Read live Connect capabilities only after membership and provider ownership checks. */
export function getVerifiedConnectStatus(ctx: {
  userId: string;
  orgId: string;
}) {
  return withBillingOrganization(ctx, async (_tx, org) => {
    if (!org.stripeAccountId) {
      return { connected: false, chargesEnabled: false, payoutsEnabled: false };
    }
    try {
      const account = await verifyConnectAccount(
        org.stripeAccountId,
        ctx.orgId,
      );
      return {
        connected: true,
        chargesEnabled: account.charges_enabled,
        payoutsEnabled: account.payouts_enabled,
        accountId: account.id,
      };
    } catch (error) {
      if (error instanceof TRPCError) throw error;
      console.error(
        "[billing.getConnectStatus] Could not retrieve Stripe account",
      );
      return { connected: false, chargesEnabled: false, payoutsEnabled: false };
    }
  });
}
