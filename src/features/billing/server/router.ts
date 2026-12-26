import { TRPCError } from "@trpc/server";
import { and, eq, isNull } from "drizzle-orm";
import {
  createTRPCRouter,
  protectedProcedure,
  rateLimitedProcedure,
} from "@/lib/trpc/init";
import { organizations } from "@/db/schema";
import { stripe } from "@/lib/stripe/server";
import { withBillingOrganization } from "./organization";
import {
  getVerifiedConnectStatus,
  verifyConnectAccount,
} from "./connect-status";

function requireOwnerOrAdmin(role: string) {
  if (role !== "owner" && role !== "admin") {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Only owners and admins can manage billing.",
    });
  }
}

export const billingRouter = createTRPCRouter({
  createConnectLink: rateLimitedProcedure.mutation(async ({ ctx }) => {
    requireOwnerOrAdmin(ctx.role);
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
    try {
      return await withBillingOrganization(ctx, async (tx, org) => {
        let accountId = org.stripeAccountId;
        if (!accountId) {
          const account = await stripe.accounts.create(
            {
              type: "express",
              metadata: { orgId: ctx.orgId, orgName: org.name },
            },
            { idempotencyKey: `connect_create_${ctx.orgId}` },
          );
          // The org lock serializes contenders; the predicate and row count fail closed.
          const bound = await tx
            .update(organizations)
            .set({ stripeAccountId: account.id })
            .where(
              and(
                eq(organizations.id, ctx.orgId),
                isNull(organizations.stripeAccountId),
              ),
            )
            .returning({ id: organizations.id });
          if (bound.length !== 1)
            throw new TRPCError({
              code: "CONFLICT",
              message:
                "Stripe account could not be connected. Please try again.",
            });
          accountId = account.id;
        }
        await verifyConnectAccount(accountId, ctx.orgId);
        const link = await stripe.accountLinks.create({
          account: accountId,
          refresh_url: `${appUrl}/settings/billing/connect/refresh`,
          return_url: `${appUrl}/settings/billing/connect/callback`,
          type: "account_onboarding",
        });
        return { url: link.url };
      });
    } catch (error) {
      if (error instanceof TRPCError) throw error;
      console.error("[billing.createConnectLink] Connect flow failed");
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "Could not connect Stripe. Please try again.",
        cause: error,
      });
    }
  }),

  getConnectStatus: protectedProcedure.query(async ({ ctx }) => {
    requireOwnerOrAdmin(ctx.role);
    return getVerifiedConnectStatus(ctx);
  }),

  createPortalLink: rateLimitedProcedure.mutation(async ({ ctx }) => {
    requireOwnerOrAdmin(ctx.role);
    try {
      return await withBillingOrganization(ctx, async (_tx, org) => {
        if (!org.stripeAccountId || !org.stripeOnboardingComplete) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Stripe account not fully connected yet.",
          });
        }
        await verifyConnectAccount(org.stripeAccountId, ctx.orgId);
        const link = await stripe.accounts.createLoginLink(org.stripeAccountId);
        return { url: link.url };
      });
    } catch (error) {
      if (error instanceof TRPCError) throw error;
      console.error("[billing.createPortalLink] Portal link generation failed");
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "Could not open Stripe. Please try again.",
        cause: error,
      });
    }
  }),
});
