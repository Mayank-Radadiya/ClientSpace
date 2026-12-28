import { Redis } from "@upstash/redis";
import { Ratelimit } from "@upstash/ratelimit";
import {
  protectRateLimiter,
  usesLocalRateLimitFallback,
  type SharedRateLimiter,
} from "./rate-limit-availability";

// ponytail: lazy init so module can be imported during build/type-check without env vars
let _redis: Redis | null = null;

export function getRedis(): Redis {
  if (!_redis) {
    if (
      !process.env.UPSTASH_REDIS_REST_URL ||
      !process.env.UPSTASH_REDIS_REST_TOKEN
    ) {
      throw new Error(
        "Missing UPSTASH_REDIS_REST_URL or UPSTASH_REDIS_REST_TOKEN environment variable",
      );
    }
    _redis = Redis.fromEnv();
  }
  return _redis;
}

/** @deprecated Use getRedis() instead. Kept for backwards compat during migration. */
export const redis = new Proxy({} as Redis, {
  get(_target, prop, receiver) {
    return Reflect.get(getRedis(), prop, receiver);
  },
});

export function getRedisKey(key: string): string {
  const isProd = process.env.NODE_ENV === "production";
  const prefix = isProd ? "clientspace:prod:" : "clientspace:dev:";
  return `${prefix}${key}`;
}

/**
 * User-identity scoped rate limiter for mutations.
 * Max 30 writes/minute per user.
 */
export const mutationRateLimiter = protectRateLimiter(
  () =>
    new Ratelimit({
      redis: getRedis(),
      limiter: Ratelimit.slidingWindow(30, "60 s"),
      analytics: true,
      prefix: "ratelimit:mutation",
    }),
);

/** Return the guarded per-user mutation quota; raw provider access remains private. */
export function getMutationRateLimiter(): SharedRateLimiter {
  return mutationRateLimiter;
}

/** Revoke a token until its original expiration. */
export async function blockToken(
  jti: string,
  expiresAtMs: number,
): Promise<boolean> {
  if (usesLocalRateLimitFallback()) return true;
  const key = getRedisKey(`jwt:blocklist:${jti}`);
  const ttlSeconds = Math.max(1, Math.ceil((expiresAtMs - Date.now()) / 1000));
  try {
    await getRedis().setex(key, ttlSeconds, "1");
    return true;
  } catch (error) {
    console.error("[jwtBlocklist] Failed to block token:", error);
    return false;
  }
}

/** Block access when a production revocation check cannot be completed. */
export async function isTokenBlocked(jti: string): Promise<boolean> {
  if (usesLocalRateLimitFallback()) return false;
  const key = getRedisKey(`jwt:blocklist:${jti}`);
  try {
    const result = await getRedis().get(key);
    return result === "1" || result === 1;
  } catch (error) {
    console.error("[jwtBlocklist] Failed to check blocked token:", error);
    return process.env.NODE_ENV === "production";
  }
}
