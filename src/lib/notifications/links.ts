import { DEFAULT_APP_ORIGIN, getAppOrigin, getAppUrl } from "@/lib/app-url";
import { workspacePortalPath } from "@/lib/auth/portal-destination";

/** Resolve new and stored links to the recipient's route on the current host. */
export function notificationActionPath(
  actionUrl: string | undefined,
  recipientRole: string,
): string | undefined {
  if (!actionUrl) return undefined;

  const origin = getAppOrigin();
  try {
    const url = new URL(actionUrl, origin);
    if (
      (url.origin !== origin && url.origin !== DEFAULT_APP_ORIGIN) ||
      url.username ||
      url.password ||
      url.pathname.startsWith("//")
    ) {
      return undefined;
    }

    const destination = () => `${url.pathname}${url.search}${url.hash}`;
    if (recipientRole !== "client") return destination();

    const path = url.pathname.replace(/\/$/, "");
    if (path === "/portal" || path.startsWith("/portal/")) return destination();
    if (/^\/invoices(?:\/[^/]+)?$/.test(path)) {
      url.pathname = `/portal${path}`;
      return destination();
    }

    const project = /^\/projects\/([^/]+)(?:\/(files)(?:\/[^/]+)?)?$/.exec(
      path,
    );
    if (project) {
      url.pathname = `/portal/projects/${project[1]}${project[2] ? "/files" : ""}`;
      return destination();
    }

    if (path === "/projects") {
      return "/portal/projects";
    }

    if (path === "/settings/notifications") {
      return "/portal/settings";
    }

    return "/portal";
  } catch {
    return undefined;
  }
}

/** Resolve a notification link for delivery outside the app. */
export function notificationActionUrl(
  actionUrl: string | undefined,
  recipientRole: string,
  workspace?: {
    id: string;
    customDomain?: string | null;
    customDomainVerified?: boolean;
    customDomainStatus?: string;
  },
): string | undefined {
  const path = notificationActionPath(actionUrl, recipientRole);
  if (!path) return undefined;
  if (recipientRole !== "client" || !workspace) return getAppUrl(path);

  const hostname = workspace.customDomain;
  if (
    workspace.customDomainVerified &&
    workspace.customDomainStatus === "active" &&
    hostname &&
    hostname.length <= 253 &&
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i.test(hostname)
  ) {
    return `https://${hostname}${path}`;
  }

  return getAppUrl(workspacePortalPath(workspace.id, path));
}
