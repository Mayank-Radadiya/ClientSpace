import { TRPCError } from "@trpc/server";
import { and, eq, inArray } from "drizzle-orm";
import { withSystemRLS } from "@/db/createDrizzleClient";
import type { TransactionScope } from "@/db/rls";
import { organizations, orgMemberships } from "@/db/schema";

type BillingOrganization = Pick<
  typeof organizations.$inferSelect,
  "id" | "name" | "stripeAccountId" | "stripeOnboardingComplete"
>;

/** Serialize binding changes and authorize live membership before reading provider IDs. */
export function withBillingOrganization<T>(
  ctx: { userId: string; orgId: string },
  operation: (tx: TransactionScope, org: BillingOrganization) => Promise<T>,
) {
  return withSystemRLS(async (tx) => {
    const [locked] = await tx
      .select({ id: organizations.id })
      .from(organizations)
      .where(eq(organizations.id, ctx.orgId))
      .for("update");
    const [membership] = await tx
      .select({ userId: orgMemberships.userId })
      .from(orgMemberships)
      .where(
        and(
          eq(orgMemberships.orgId, ctx.orgId),
          eq(orgMemberships.userId, ctx.userId),
          inArray(orgMemberships.role, ["owner", "admin"]),
        ),
      )
      .for("share");
    if (!membership || !locked)
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "Only owners and admins can manage billing.",
      });
    const org = await tx.query.organizations.findFirst({
      where: eq(organizations.id, ctx.orgId),
      columns: {
        id: true,
        name: true,
        stripeAccountId: true,
        stripeOnboardingComplete: true,
      },
    });
    if (!org)
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "Organization not found.",
      });
    return operation(tx, org);
  });
}
