import { z } from "zod";
import { getOrgMemberships } from "@/lib/auth/getOrgMemberships";
import { getActiveOrgId } from "@/lib/auth/orgSwitcher";
import { canManageWorkspace } from "@/lib/auth/workspace-capabilities";

export const onboardingWorkspaceIdSchema = z.uuid();

export const workspaceLookupError =
  "We couldn’t load your workspace. Please try again.";

/** Resolve the active workspace only if the authenticated user can manage it. */
export async function getOnboardingWorkspace(
  userId: string,
  expectedOrgId?: string,
) {
  const activeOrgId = await getActiveOrgId();
  if (expectedOrgId !== undefined && expectedOrgId !== activeOrgId) {
    return { status: "changed" } as const;
  }

  try {
    const memberships = await getOrgMemberships(userId);
    if (memberships.length === 0) return { status: "missing" } as const;

    const membership = memberships.find(({ orgId }) => orgId === activeOrgId);
    if (!membership || !canManageWorkspace(membership.role)) {
      return { status: "denied" } as const;
    }
    return {
      status: "ready",
      orgId: membership.orgId,
      name: membership.organization.name,
    } as const;
  } catch {
    console.error("Onboarding workspace membership lookup failed.");
    return { status: "unavailable" } as const;
  }
}
