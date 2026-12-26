import { cache } from "react";
import { withRLS } from "@/db/rls";
import { organizations, orgMemberships } from "@/db/schema";
import { eq } from "drizzle-orm";

/**
 * Request-scoped cached org membership fetch.
 * ponytail: one query per request instead of two (session.ts + init.ts both need this)
 */
export const getOrgMemberships = cache(async (userId: string) => {
  return withRLS({ userId, orgId: "SYSTEM" }, (tx) =>
    tx
      .select({
        orgId: orgMemberships.orgId,
        role: orgMemberships.role,
        organization: {
          id: organizations.id,
          name: organizations.name,
          slug: organizations.slug,
        },
      })
      .from(orgMemberships)
      .innerJoin(organizations, eq(organizations.id, orgMemberships.orgId))
      .where(eq(orgMemberships.userId, userId)),
  );
});
