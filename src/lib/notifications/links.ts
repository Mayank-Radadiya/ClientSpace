import { getAppOrigin } from "@/lib/app-url";

/** Resolve a notification link to an app route the recipient can open. */
export function notificationActionUrl(
  actionUrl: string | undefined,
  recipientRole: string,
): string | undefined {
  if (!actionUrl) return undefined;

  const origin = getAppOrigin();
  try {
    const url = new URL(actionUrl, origin);
    if (url.origin !== origin || url.username || url.password) {
      return undefined;
    }

    if (recipientRole !== "client") return url.href;

    const path = url.pathname.replace(/\/$/, "");
    if (path === "/portal" || path.startsWith("/portal/")) return url.href;
    if (/^\/invoices(?:\/[^/]+)?$/.test(path)) {
      url.pathname = `/portal${path}`;
      return url.href;
    }

    const project = /^\/projects\/([^/]+)(?:\/(files)(?:\/[^/]+)?)?$/.exec(
      path,
    );
    if (project) {
      url.pathname = `/portal/projects/${project[1]}${project[2] ? "/files" : ""}`;
      return url.href;
    }

    if (path === "/projects") {
      return new URL("/portal/projects", origin).href;
    }

    if (path === "/settings/notifications") {
      return new URL("/portal/settings", origin).href;
    }

    return new URL("/portal", origin).href;
  } catch {
    return undefined;
  }
}
