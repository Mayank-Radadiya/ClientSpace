import { and, eq, ne } from "drizzle-orm";
import { withSystemRLS } from "@/db/createDrizzleClient";
import { organizations } from "@/db/schema";
import { inngest } from "@/inngest/client";
import { getStripe } from "@/lib/stripe/server";
import {
  accountUpdatedEvent,
  canProcessStripeReceipt,
  finishStripeReceipt,
  lockStripeReceipt,
} from "@/lib/stripe/webhook-events";

export const handleAccountUpdated = inngest.createFunction(
  { id: "stripe-account-updated", retries: 3 },
  { event: "stripe/account.updated" },
  async ({ event, step }) => {
    const data = accountUpdatedEvent.safeParse(event.data);
    if (!data.success) {
      console.warn("[stripe-account] Invalid account update event");
      return { ok: false, skipped: "invalid_payload" };
    }
    const { eventId, stripeAccountId } = data.data;

    return step.run("sync-account", () =>
      withSystemRLS(async (tx) => {
        if (eventId) {
          const receipt = await lockStripeReceipt(
            tx,
            eventId,
            "account.updated",
          );
          if (!canProcessStripeReceipt(receipt))
            return { ok: true, skipped: "receipt_already_handled" };
        }

        const [org, conflictingOrg] = await tx
          .select({ id: organizations.id })
          .from(organizations)
          .where(eq(organizations.stripeAccountId, stripeAccountId))
          .limit(2)
          .for("update");

        if (!org || conflictingOrg) {
          const reason = org
            ? "connected_account_not_unique"
            : "connected_account_not_found";
          await finishStripeReceipt(tx, eventId, org ? "failed" : "ignored", {
            lastError: reason,
          });
          return { ok: !org, skipped: reason };
        }

        // Capture provider state under the account's organization row lock.
        // An old delivery may trigger reconciliation but cannot replay stale flags.
        let chargesEnabled;
        try {
          const account = await getStripe().accounts.retrieve(stripeAccountId);
          if (account.id !== stripeAccountId) throw new Error();
          chargesEnabled = account.charges_enabled;
        } catch {
          throw new Error(
            "Could not reconcile Stripe Connect account readiness.",
          );
        }

        // The schema only persists charge readiness; payouts are still available via live billing status.
        await tx
          .update(organizations)
          .set({
            stripeOnboardingComplete: chargesEnabled,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(organizations.id, org.id),
              eq(organizations.stripeAccountId, stripeAccountId),
              ne(organizations.stripeOnboardingComplete, chargesEnabled),
            ),
          );
        await finishStripeReceipt(tx, eventId, "processed", { orgId: org.id });
        return { ok: true, orgId: org.id, chargesEnabled };
      }),
    );
  },
);
