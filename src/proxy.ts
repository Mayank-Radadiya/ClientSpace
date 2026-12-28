// src/proxy.ts
// Root middleware for Next.js App Router.
// Handles: Custom domain rewriting, session refresh, route guards, and Upstash rate limiting.
//
// ━━━ Custom Domain Flow ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
//
// When a request arrives from a non-clientspace domain (e.g. portal.acme.com):
//   1. Strip incoming tenant identity headers
//   2. Resolve the verified hostname against the database for this request
//   3. If found: rewrite the request to the existing /portal routes
//      and forward verified tenant identity in request headers
//   4. If not found: rewrite to /domain-not-found
//   5. Admin/dashboard paths on custom domains → redirect to the app dashboard

import { NextResponse, type NextRequest } from "next/server";
import { getClientIp } from "@/lib/auth/client-ip";
import { updateSession } from "@/lib/supabase/middleware";
import { PORTAL_WORKSPACE_PATH } from "@/lib/auth/portal-destination";
import { and, eq } from "drizzle-orm";
import { withSystemRLS } from "@/db/createDrizzleClient";
import { organizations } from "@/db/schema";
import {
  DEFAULT_APP_ORIGIN,
  getAppOrigin,
  getAppUrl,
  parseAppOrigin,
} from "@/lib/app-url";
import {
  checkSharedRateLimit,
  hasRedisRateLimitConfig,
  RATE_LIMIT_UNAVAILABLE,
  type SharedRateLimiter,
} from "@/lib/rate-limit-availability";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { SHARE_PRIVATE_HEADERS } from "@/features/share-links/server/security";

// ---------------------------------------------------------------------------
// Rate Limiting (Upstash)
// ---------------------------------------------------------------------------
// Lazy-initialized: only created if env vars exist.
// This allows local dev without Upstash credentials.

let authRateLimit: SharedRateLimiter | null = null;
let apiRateLimit: SharedRateLimiter | null = null;

function getRateLimiters() {
  if (authRateLimit && apiRateLimit) return { authRateLimit, apiRateLimit };

  if (
    process.env.UPSTASH_REDIS_REST_URL &&
    process.env.UPSTASH_REDIS_REST_TOKEN
  ) {
    const redis = new Redis({
      url: process.env.UPSTASH_REDIS_REST_URL,
      token: process.env.UPSTASH_REDIS_REST_TOKEN,
    });

    // PRD: 20 requests per minute for auth endpoints
    authRateLimit = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(20, "1 m"),
    });

    // PRD: 100 requests per minute per authenticated user
    apiRateLimit = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(100, "1 m"),
    });
  }

  return { authRateLimit, apiRateLimit };
}

/** Keep public auth forms renderable without credentials; submissions still fail closed. */
async function quotaResponse(
  kind: "authRateLimit" | "apiRateLimit",
  key: string,
  request: NextRequest,
) {
  if (
    kind === "authRateLimit" &&
    !hasRedisRateLimitConfig() &&
    ["GET", "HEAD"].includes(request.method) &&
    !request.nextUrl.pathname.startsWith("/api/")
  )
    return null;
  try {
    const limiter = getRateLimiters()[kind];
    if (await checkSharedRateLimit(limiter, key)) return null;
    return new NextResponse("Too Many Requests", { status: 429 });
  } catch {
    return new NextResponse(RATE_LIMIT_UNAVAILABLE, { status: 503 });
  }
}

// ---------------------------------------------------------------------------
// Custom Domain Resolution
// ---------------------------------------------------------------------------

type DomainBinding = {
  orgId: string;
  slug: string;
} | null;

const PRIMARY_HOST = new URL(DEFAULT_APP_ORIGIN).hostname;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const AUTH_PATH =
  /^\/(?:login|signup|sign-up|forgot-password|verify|update-password|portal\/update-password|invite\/accept|api\/auth)(?:\/|$)/;

function allowsLocalHosts(): boolean {
  return (
    process.env.VERCEL_ENV !== "production" ||
    process.env.ALLOW_LOCAL_HOSTS === "true"
  );
}

/** Extract a normalized DNS name or bracketed IPv6 literal from a Host value. */
export function normalizeHostname(hostHeader: string): string | null {
  const host = hostHeader.trim();
  if (host === "::1") return "[::1]";

  const match = /^(\[[0-9a-f:.]+\]|[a-z0-9.-]+)(?::\d+)?$/i.exec(host);
  if (!match) return null;

  try {
    // Use URL to validate the port and IPv6 syntax. Preserve the original DNS
    // labels to avoid treating alternative IPv4 spellings as loopback.
    const parsed = new URL(`http://${host}`);
    return match[1]!.startsWith("[")
      ? parsed.hostname
      : match[1]!.toLowerCase().replace(/\.$/, "");
  } catch {
    return null;
  }
}

/** Recognize first-party hosts and the explicitly configured deployment hosts. */
export function isClientspaceDomain(
  host: string,
  appUrl = process.env.NEXT_PUBLIC_APP_URL,
  vercelUrl = process.env.VERCEL_URL,
): boolean {
  const hostname = normalizeHostname(host);
  if (!hostname) return false;
  if (LOCAL_HOSTS.has(hostname)) return allowsLocalHosts();

  const isPrimarySubdomain =
    hostname.endsWith(`.${PRIMARY_HOST}`) &&
    hostname
      .slice(0, -(PRIMARY_HOST.length + 1))
      .split(".")
      .every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label));
  const appOrigin = parseAppOrigin(appUrl);
  return (
    hostname === PRIMARY_HOST ||
    isPrimarySubdomain ||
    (appOrigin !== null &&
      hostname === normalizeHostname(new URL(appOrigin).host)) ||
    hostname === normalizeHostname(vercelUrl ?? "")
  );
}

async function lookupOrgByDomain(domain: string): Promise<DomainBinding> {
  // Read the indexed binding on every request. A lookup racing a revocation
  // can see its original snapshot, but cannot republish that binding.
  try {
    const matches = await withSystemRLS((tx) =>
      tx.query.organizations.findMany({
        where: and(
          eq(organizations.customDomain, domain),
          eq(organizations.customDomainVerified, true),
          eq(organizations.customDomainStatus, "active"),
        ),
        columns: { id: true, slug: true },
        limit: 2,
      }),
    );
    const match = matches.length === 1 ? matches[0] : null;
    return match ? { orgId: match.id, slug: match.slug } : null;
  } catch {
    console.error("[proxy] Portal domain lookup failed");
    return null;
  }
}

// ---------------------------------------------------------------------------
// Proxy
// ---------------------------------------------------------------------------

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // ── SECURITY: Strip any incoming custom-domain identity headers ───────────
  // These headers are SET by this middleware, not read from the incoming request.
  // Stripping them prevents header injection attacks.
  const sanitizedHeaders = new Headers(request.headers);
  sanitizedHeaders.delete("x-org-id");
  sanitizedHeaders.delete("x-org-slug");
  sanitizedHeaders.delete("x-custom-domain");

  const host = request.headers.get("host") ?? "";
  const firstParty = isClientspaceDomain(host);
  if (
    /^\/(?:share\/[^/]+|api\/share\/[^/]+\/(?:password|download))\/?$/.test(
      pathname,
    )
  ) {
    if (!firstParty)
      return new NextResponse(null, {
        status: 404,
        headers: SHARE_PRIVATE_HEADERS,
      });

    // Avoid running the page for HEAD and browser-initiated speculation.
    const prefetch =
      request.headers.get("purpose") === "prefetch" ||
      request.headers.get("sec-purpose")?.includes("prefetch");
    if (request.method === "HEAD" || prefetch) {
      return new NextResponse(null, {
        status: 204,
        headers: SHARE_PRIVATE_HEADERS,
      });
    }

    const response = NextResponse.next({
      request: { headers: sanitizedHeaders },
    });
    for (const [name, value] of Object.entries(SHARE_PRIVATE_HEADERS)) {
      response.headers.set(name, value);
    }
    return response;
  }
  if (pathname === PORTAL_WORKSPACE_PATH) {
    // The handoff reads auth on GET/HEAD. Only the route's origin-checked
    // POST may refresh the session or write cookies.
    if (!firstParty) return new NextResponse(null, { status: 404 });
    return NextResponse.next({ request: { headers: sanitizedHeaders } });
  }

  const domain = normalizeHostname(host);
  if (domain && LOCAL_HOSTS.has(domain) && !allowsLocalHosts()) {
    return new NextResponse(null, { status: 404 });
  }

  const isAuthEndpoint = AUTH_PATH.test(pathname);
  if (isAuthEndpoint) {
    const ip = getClientIp(request.headers) ?? "unknown";
    const limited = await quotaResponse("authRateLimit", `auth_${ip}`, request);
    if (limited) return limited;
  }

  const isSignupPath =
    pathname.startsWith("/signup") || pathname.startsWith("/sign-up");

  // The shared password action returns to /dashboard. Keep that specific
  // same-origin navigation within the verified client portal.
  const referer = request.headers.get("referer");
  const source = referer && URL.canParse(referer) ? new URL(referer) : null;
  const portalPasswordReturn =
    !firstParty &&
    pathname === "/dashboard" &&
    source !== null &&
    normalizeHostname(source.host) === domain &&
    ["/portal/update-password", "/update-password"].includes(source.pathname);

  // ── 0. Custom domain routing ──────────────────────────────────────────────
  if (!firstParty) {
    if (pathname === "/forgot-password") {
      return NextResponse.redirect(getAppUrl("/forgot-password"));
    }

    // Admin/dashboard paths on custom domains → redirect to main app
    // Custom domains are portal-only.
    if (
      (pathname.startsWith("/dashboard") && !portalPasswordReturn) ||
      pathname.startsWith("/settings") ||
      isSignupPath
    ) {
      // Next can relativize a cross-host target against its internal server
      // URL and strip flight headers before calling this proxy. Fetches
      // for dashboard content on a portal host have no local destination.
      if (
        request.headers.get("sec-fetch-dest") === "empty" ||
        request.headers.get("purpose") === "prefetch" ||
        request.headers.get("sec-purpose")?.includes("prefetch")
      ) {
        return new NextResponse(null, { status: 204 });
      }
      return NextResponse.redirect(new URL("/dashboard", getAppOrigin()));
    }

    const org = domain ? await lookupOrgByDomain(domain) : null;

    if (!org || !domain) {
      // Unknown or unverified domain — show a friendly error page
      return NextResponse.rewrite(new URL("/domain-not-found", request.url), {
        request: { headers: sanitizedHeaders },
      });
    }

    sanitizedHeaders.set("x-org-id", org.orgId);
    sanitizedHeaders.set("x-org-slug", org.slug);
    sanitizedHeaders.set("x-custom-domain", domain);

    if (/^\/api\/(?:invoices|contracts)\/[^/]+\/pdf$/.test(pathname)) {
      return NextResponse.next({ request: { headers: sanitizedHeaders } });
    }

    const isLogin = pathname === "/login";
    const { response, user } = await updateSession(request, sanitizedHeaders);
    if (user && !isAuthEndpoint) {
      const limited = await quotaResponse(
        "apiRateLimit",
        `user_${user.id}`,
        request,
      );
      if (limited) return limited;
    }

    if (isLogin || /^\/api\/trpc(?:\/|$)/.test(pathname)) return response;

    const isPortalPath =
      pathname === "/portal" || pathname.startsWith("/portal/");
    const portalPath = portalPasswordReturn
      ? "/portal/settings"
      : isPortalPath
        ? pathname
        : pathname === "/"
          ? "/portal"
          : `/portal${pathname}`;
    if (!user) {
      const login = new URL("/login", request.url);
      login.host = host.trim();
      login.searchParams.set("next", portalPath + request.nextUrl.search);
      const redirect = NextResponse.redirect(login);
      response.cookies
        .getAll()
        .forEach((cookie) => redirect.cookies.set(cookie));
      return redirect;
    }
    if (portalPasswordReturn) {
      const target = request.nextUrl.clone();
      target.pathname = portalPath;
      target.search = "";
      const redirect = NextResponse.redirect(target);
      response.cookies
        .getAll()
        .forEach((cookie) => redirect.cookies.set(cookie));
      return redirect;
    }
    if (isPortalPath) return response;

    const url = request.nextUrl.clone();
    url.pathname = portalPath;
    const rewrite = NextResponse.rewrite(url, {
      request: { headers: sanitizedHeaders },
    });
    response.cookies.getAll().forEach((cookie) => rewrite.cookies.set(cookie));
    return rewrite;
  }

  // ── 2. Refresh session + route guards ────────────────────────────────────
  // updateSession() calls getUser(), handles redirects, and returns the user.
  const { response, user } = await updateSession(request, sanitizedHeaders);

  // If a redirect was issued by updateSession, return immediately.
  if (response.headers.get("location")) {
    return response;
  }

  // ── 3. Rate limit authenticated requests (user-ID based, 100/min) ────────
  // We already have user.id from the getUser() call above — no extra latency.
  if (
    user &&
    (pathname.startsWith("/dashboard") || pathname.startsWith("/api/trpc"))
  ) {
    const limited = await quotaResponse(
      "apiRateLimit",
      `user_${user.id}`,
      request,
    );
    if (limited) return limited;
  }

  if (user && pathname.startsWith("/portal")) {
    const limited = await quotaResponse(
      "apiRateLimit",
      `user_${user.id}`,
      request,
    );
    if (limited) return limited;
  }

  return response;
}

export const config = {
  matcher: [
    "/share/:token",
    "/api/share/:token/:action",
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - Static asset extensions
     */
    "/((?!_next/static|_next/image|favicon.ico|api/webhooks|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
