export const RATE_LIMIT_UNAVAILABLE =
  "Service temporarily unavailable. Please try again shortly.";

/** Identifies a sanitized quota outage without exposing the underlying connection error. */
export class RateLimitUnavailableError extends Error {
  constructor() {
    super(RATE_LIMIT_UNAVAILABLE);
  }
}

export function hasRedisRateLimitConfig() {
  return Boolean(
    process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN,
  );
}

export function usesLocalRateLimitFallback() {
  return (
    process.env.NODE_ENV !== "production" &&
    !process.env.UPSTASH_REDIS_REST_URL &&
    !process.env.UPSTASH_REDIS_REST_TOKEN
  );
}

export type SharedRateLimiter = {
  limit: (key: string) => Promise<{ success: boolean; reason?: string }>;
};

/** Only deliberately unconfigured development may proceed without shared Redis. */
export async function checkSharedRateLimit(
  limiter: SharedRateLimiter | (() => SharedRateLimiter) | null,
  key: string,
): Promise<boolean> {
  if (usesLocalRateLimitFallback()) return true;
  try {
    if (!hasRedisRateLimitConfig() || !limiter) throw new Error();
    const result = await (
      typeof limiter === "function" ? limiter() : limiter
    ).limit(key);
    if (result.reason !== "timeout") return result.success;
  } catch {
    // Never expose connection details or treat an outage as confirmed quota.
  }
  throw new RateLimitUnavailableError();
}

/** Expose only a guarded quota API and initialize the provider lazily. */
export function protectRateLimiter(
  createLimiter: () => SharedRateLimiter,
): SharedRateLimiter {
  let limiter: SharedRateLimiter | undefined;
  return {
    limit: async (key) => ({
      success: await checkSharedRateLimit(
        () => (limiter ??= createLimiter()),
        key,
      ),
    }),
  };
}
