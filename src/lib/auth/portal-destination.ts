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

/** Parse the workspace link before changing the active organization. */
export function readPortalWorkspace(params: URLSearchParams) {
  const orgId = orgIdSchema.safeParse(params.get("orgId"));
  const destination = portalDestination(params.get("next"));
  return orgId.success && destination
    ? { orgId: orgId.data, destination }
    : null;
}

/** Restrict portal login continuation to routes used by notification links. */
export function portalLoginDestination(
  value: string | null,
  customHost: boolean,
): string | null {
  if (customHost) return portalDestination(value);
  const url = internalUrl(value);
  if (url?.pathname !== PORTAL_WORKSPACE_PATH) return portalDestination(value);
  const target = readPortalWorkspace(url.searchParams);
  if (!target) return null;
  const destination = portalDestination(
    withLoginFragment(target.destination, url.hash),
  );
  return destination ? workspacePortalPath(target.orgId, destination) : null;
}
