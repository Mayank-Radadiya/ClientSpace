import { isIP } from "node:net";
import { Ratelimit } from "@upstash/ratelimit";
import { getRedis } from "@/lib/redis";

const quotas = { view: 30, submit: 5 };
const windowMs = 10 * 60_000;
const maxLocalSources = 4096;
type RequestKind = keyof typeof quotas;
const windows = new Map<string, { expiresAt: number; count: number }>();
const limiters = new Map<RequestKind, Ratelimit>();

function allowLocally(key: string, quota: number) {
  const now = Date.now();
  for (const [source, window] of windows) {
    if (window.expiresAt > now) break;
    windows.delete(source);
  }

  const window = windows.get(key);
  if (window) {
    if (window.count >= quota) return false;
    window.count++;
    return true;
  }
  if (windows.size >= maxLocalSources) return false;

  windows.set(key, { expiresAt: now + windowMs, count: 1 });
  return true;
}

/** Apply the public survey quota, failing closed on a configured Redis error. */
export async function allowSurveyRequest(kind: RequestKind, source: string) {
  const ip = isIP(source) ? source : "unknown";
  const { UPSTASH_REDIS_REST_URL: url, UPSTASH_REDIS_REST_TOKEN: token } =
    process.env;
  if (process.env.NODE_ENV !== "production" && !url && !token)
    return allowLocally(`${kind}:${ip}`, quotas[kind]);

  try {
    if (!url || !token) return false;
    let limiter = limiters.get(kind);
    if (!limiter) {
      limiter = new Ratelimit({
        redis: getRedis(),
        limiter: Ratelimit.slidingWindow(quotas[kind], "10 m"),
        prefix: `ratelimit:csat:${kind}`,
      });
      limiters.set(kind, limiter);
    }
    const result = await limiter.limit(ip);
    return result.reason !== "timeout" && result.success;
  } catch {
    return false;
  }
}

function trustedProxyHeader() {
  const header =
    process.env.SHARE_TRUSTED_PROXY_IP_HEADER?.trim().toLowerCase();
  if (
    !header ||
    !/^[a-z0-9][a-z0-9-]*$/.test(header) ||
    ["forwarded", "x-forwarded-for", "x-vercel-forwarded-for"].includes(header)
  )
    return null;
  return header;
}

/** Use one proxy-verified address or share an untrusted-source budget. */
export function surveyRequestSource(headers: Pick<Headers, "get">) {
  const header =
    process.env.VERCEL === "1"
      ? "x-vercel-forwarded-for"
      : trustedProxyHeader();
  const ip = header ? headers.get(header)?.trim() : null;
  return ip && !ip.includes("%") && isIP(ip) ? ip : "unknown";
}
