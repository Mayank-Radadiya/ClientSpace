import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { getActiveOrgId } from "./orgSwitcher";
import { getOrgMemberships } from "./getOrgMemberships";

/**
 * Resolves the current user's session and org context.
 * Returns the necessary Tenant IDs. The database operations must use withRLS.
 *
 * Used by ALL Server Actions across the application.
 * Never use the bare `db` export from @/db in Server Actions.
 *
 * With a required org, the caller must be a member of that exact organization.
 * Verified portal hosts also require a client membership for page and action context.
 */
export async function getSessionContext(requiredOrgId?: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  // ponytail: use shared cached query instead of duplicating the membership fetch
  const memberships = await getOrgMemberships(user.id);

  if (!memberships || memberships.length === 0) return null;

  const portalOrgId =
    requiredOrgId === undefined ? (await headers()).get("x-org-id") : null;
  const exactOrgId = requiredOrgId ?? portalOrgId;
  const preferredOrgId = exactOrgId ?? (await getActiveOrgId());
  const preferredMembership = memberships.find(
    (m) => m.orgId === preferredOrgId,
  );

  // Routes with a verified host tenant must never fall back to another org.
  if (exactOrgId !== null && !preferredMembership) return null;
  if (portalOrgId && preferredMembership?.role !== "client") return null;
  const activeMembership = preferredMembership ?? memberships[0]!;

  return {
    userId: user.id,
    orgId: activeMembership.orgId,
    role: activeMembership.role as "owner" | "admin" | "member" | "client",
    availableOrgs: memberships.map((m) => ({
      orgId: m.orgId,
      orgName: m.organization.name,
      orgSlug: m.organization.slug,
      role: m.role,
    })),
  };
}
