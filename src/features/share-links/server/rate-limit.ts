import { isIP } from "node:net";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

const budgets = {
  lookup: { requests: 30, seconds: 60 },
  password: { requests: 5, seconds: 600 },
  "password-link": { requests: 15, seconds: 600 },
  download: { requests: 15, seconds: 60 },
} as const;

type Budget = keyof typeof budgets;
type Window = { count: number; expiresAt: number };
const memory = new Map<string, Window>();
const limiters = new Map<Budget, Ratelimit>();
let nextCleanup = 0;

function allowInMemory(kind: Budget, identity: string) {
  const now = Date.now();
  if (now >= nextCleanup) {
    for (const [key, window] of memory) {
      if (window.expiresAt <= now) memory.delete(key);
    }
    nextCleanup = now + 60_000;
  }

  const { requests, seconds } = budgets[kind];
  const key = `${kind}:${identity}`;
  let window = memory.get(key);
  if (!window || window.expiresAt <= now) {
    // Deny new keys at capacity so eviction cannot reset an existing budget.
    if (!window && memory.size >= 4096) return false;
    window = { count: 0, expiresAt: now + seconds * 1000 };
    memory.set(key, window);
  }

  if (window.count >= requests) return false;
  window.count++;
  return true;
}

function trustedProxyHeader() {
  const header =
    process.env.SHARE_TRUSTED_PROXY_IP_HEADER?.trim().toLowerCase();
  // Require a dedicated header set by the trusted proxy at the origin boundary.
  if (
    !header ||
    !/^[a-z0-9][a-z0-9-]*$/.test(header) ||
    ["forwarded", "x-forwarded-for", "x-vercel-forwarded-for"].includes(header)
  ) {
    return null;
  }
  return header;
}

/** Use the deployment-controlled identity or apply a shared untrusted-source budget. */
export function shareRequestIdentity(headers: Pick<Headers, "get">) {
  const header =
    process.env.VERCEL === "1"
      ? "x-vercel-forwarded-for"
      : trustedProxyHeader();
  const ip = header ? headers.get(header)?.trim() : null;
  return ip && !ip.includes("%") && isIP(ip) ? ip : "unknown";
}

/** Enforce separate endpoint budgets and deny configured limiter failures. */
export async function allowShareRequest(kind: Budget, identity: string) {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (process.env.NODE_ENV !== "production" && !url && !token)
    return allowInMemory(kind, identity);
  if (!url || !token) return false;

  try {
    let limiter = limiters.get(kind);
    if (!limiter) {
      const { requests, seconds } = budgets[kind];
      limiter = new Ratelimit({
        redis: new Redis({ url, token }),
        limiter: Ratelimit.slidingWindow(requests, `${seconds} s`),
        prefix: `ratelimit:share-links:${kind}`,
        timeout: 1500,
        ephemeralCache: false,
      });
      limiters.set(kind, limiter);
    }

    const { success, reason } = await limiter.limit(identity);
    return success && reason !== "timeout";
  } catch {
    return false;
  }
}
