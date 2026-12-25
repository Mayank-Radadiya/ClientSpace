import { and, eq, exists, inArray } from "drizzle-orm";
import { withSystemRLS } from "@/db/createDrizzleClient";
import { organizations, orgMemberships } from "@/db/schema";

type EditableSettings = Partial<
  Pick<
    typeof organizations.$inferInsert,
    | "name"
    | "address"
    | "taxNumber"
    | "brandName"
    | "accentColor"
    | "accentColorDark"
    | "poweredByHidden"
    | "customEmailFromName"
    | "customEmailDomain"
    | "customEmailDomainId"
    | "customEmailVerified"
    | "logoUrl"
    | "logoMarkUrl"
    | "faviconUrl"
  >
>;

/** Update editable fields for an owner or admin in their selected organization. */
export async function updateOrganizationSettings(
  ctx: { userId: string; orgId: string },
  values: EditableSettings,
) {
  return withSystemRLS(async (tx) => {
    // Keep direct organization updates owner-only while allowing admins to use
    // these server-owned fields after checking their current membership.
    const [updated] = await tx
      .update(organizations)
      .set({ ...values, updatedAt: new Date() })
      .where(
        and(
          eq(organizations.id, ctx.orgId),
          exists(
            tx
              .select({ userId: orgMemberships.userId })
              .from(orgMemberships)
              .where(
                and(
                  eq(orgMemberships.orgId, ctx.orgId),
                  eq(orgMemberships.userId, ctx.userId),
                  inArray(orgMemberships.role, ["owner", "admin"]),
                ),
              ),
          ),
        ),
      )
      .returning({ id: organizations.id });

    if (!updated)
      throw new Error("Organization settings could not be updated.");
  });
}
