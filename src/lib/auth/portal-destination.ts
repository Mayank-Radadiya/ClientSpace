import { z } from "zod";

const internalOrigin = "https://internal.invalid";
const MAX_DESTINATION_LENGTH = 2048;
const workspaceRoute = "/switch-org/open";
const orgIdSchema = z.string().uuid();

function internalUrl(value: string | null) {
  if (
    !value?.startsWith("/") ||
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
  if (value && value.length > MAX_DESTINATION_LENGTH) return null;
  const url = internalUrl(value);
  if (
    !url ||
    (url.pathname !== "/portal" && !url.pathname.startsWith("/portal/"))
  )
    return null;
  return url.pathname + url.search + url.hash;
}

/** Build a first-party link that selects the target workspace before navigation. */
export function workspacePortalPath(orgId: string, next: string): string {
  return `${workspaceRoute}?${new URLSearchParams({ orgId, next })}`;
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
  if (url?.pathname !== workspaceRoute) return portalDestination(value);
  const target = readPortalWorkspace(url.searchParams);
  return target ? workspacePortalPath(target.orgId, target.destination) : null;
}
