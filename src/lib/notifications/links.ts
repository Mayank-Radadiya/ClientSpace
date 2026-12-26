import { DEFAULT_APP_ORIGIN, getAppOrigin } from "@/lib/app-url";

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
): string | undefined {
  const path = notificationActionPath(actionUrl, recipientRole);
  return path ? new URL(path, getAppOrigin()).href : undefined;
}
