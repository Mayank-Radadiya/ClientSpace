import { parseReturnPath, withLoginFragment } from "./return-path";
import { z } from "zod";

const internalOrigin = "https://internal.invalid";
const MAX_DESTINATION_LENGTH = 2048;
export const PORTAL_WORKSPACE_PATH = "/switch-org/open";
const orgIdSchema = z.string().uuid();

function internalUrl(value: string | null) {
  if (
    !value?.startsWith("/") ||
    /[\\\p{Cc}]/u.test(value) ||
    value.length > MAX_DESTINATION_LENGTH * 3 + 128
  )
    return null;
  try {
    const url = new URL(value, internalOrigin);
    return url.origin === internalOrigin && !value.startsWith("//")
      ? url
      : null;
  } catch {
    return null;
  }
}

/** Accept a portal path and preserve its search parameters and fragment. */
export function portalDestination(value: string | null): string | null {
  const path = parseReturnPath(value);
  if (!path) return null;
  const { pathname } = new URL(path, internalOrigin);
  return pathname === "/portal" || pathname.startsWith("/portal/")
    ? path
    : null;
}

/** Build a first-party link that selects the target workspace before navigation. */
export function workspacePortalPath(orgId: string, next: string): string {
  return `${PORTAL_WORKSPACE_PATH}?${new URLSearchParams({ orgId, next })}`;
}

/** Accept only agency message links to a specific conversation. */
function agencyMessageDestination(value: string | null): string | null {
  const path = parseReturnPath(value);
  if (!path) return null;
  const url = new URL(path, internalOrigin);
  const thread = orgIdSchema.safeParse(url.searchParams.get("thread"));
  if (
    url.pathname !== "/messages" ||
    url.hash ||
    !thread.success ||
    Array.from(url.searchParams).length !== 1
  )
    return null;
  return `/messages?${new URLSearchParams({ thread: thread.data })}`;
}

/** Parse a workspace link and bind it to its destination's audience. */
export function readWorkspaceHandoff(params: URLSearchParams) {
  const orgId = orgIdSchema.safeParse(params.get("orgId"));
  if (
    !orgId.success ||
    params.getAll("orgId").length !== 1 ||
    params.getAll("next").length !== 1
  )
    return null;

  const value = params.get("next");
  const portal = portalDestination(value);
  if (portal)
    return {
      orgId: orgId.data,
      destination: portal,
      audience: "client",
    } as const;
  const agency = agencyMessageDestination(value);
  return agency
    ? ({ orgId: orgId.data, destination: agency, audience: "team" } as const)
    : null;
}

/** Check that the fresh membership is allowed to open this handoff. */
export function canOpenWorkspace(
  audience: "client" | "team",
  role: string | null,
) {
  return audience === "client"
    ? role === "client"
    : role === "owner" || role === "admin" || role === "member";
}

/** Restrict login continuation to destinations used by workspace notifications. */
export function portalLoginDestination(
  value: string | null,
  customHost: boolean,
): string | null {
  if (customHost) return portalDestination(value);
  const url = internalUrl(value);
  if (url?.pathname !== PORTAL_WORKSPACE_PATH) return portalDestination(value);
  const target = readWorkspaceHandoff(url.searchParams);
  if (!target) return null;
  const destination =
    target.audience === "client"
      ? portalDestination(withLoginFragment(target.destination, url.hash))
      : target.destination;
  return destination ? workspacePortalPath(target.orgId, destination) : null;
}
