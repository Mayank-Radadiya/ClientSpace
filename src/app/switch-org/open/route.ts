import { NextRequest, NextResponse } from "next/server";
import { getAppUrl } from "@/lib/app-url";
import { getUser } from "@/lib/auth/getUser";
import { getOrgMemberships } from "@/lib/auth/getOrgMemberships";
import { setActiveOrg } from "@/lib/auth/orgSwitcher";
import {
  readPortalWorkspace,
  workspacePortalPath,
} from "@/lib/auth/portal-destination";

const headers = { "Cache-Control": "private, no-store" };

/** Open an emailed portal link in its workspace after checking membership. */
export async function GET(request: NextRequest) {
  const target = readPortalWorkspace(request.nextUrl.searchParams);
  if (!target)
    return new NextResponse("Invalid portal link.", { status: 400, headers });

  const user = await getUser();
  if (!user) {
    const login = new URL(getAppUrl("/login"));
    login.searchParams.set(
      "next",
      workspacePortalPath(target.orgId, target.destination),
    );
    return NextResponse.redirect(login, { headers });
  }

  const memberships = await getOrgMemberships(user.id);
  if (
    !memberships.some(
      ({ orgId, role }) => orgId === target.orgId && role === "client",
    )
  ) {
    return new NextResponse("Portal unavailable.", { status: 404, headers });
  }

  await setActiveOrg(target.orgId);
  return NextResponse.redirect(getAppUrl(target.destination), { headers });
}
