export const RATE_LIMIT_UNAVAILABLE =
  "Service temporarily unavailable. Please try again shortly.";

export function hasRedisRateLimitConfig() {
  return Boolean(
    process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN,
  );
}

export function usesLocalRateLimitFallback() {
  return process.env.NODE_ENV !== "production" && !hasRedisRateLimitConfig();
}

export type SharedRateLimiter = {
  limit: (key: string) => Promise<{ success: boolean; reason?: string }>;
};

/** Only deliberately unconfigured development may proceed without shared Redis. */
export async function checkSharedRateLimit(
  limiter: SharedRateLimiter | null,
  key: string,
): Promise<boolean> {
  if (usesLocalRateLimitFallback()) return true;
  try {
    if (!hasRedisRateLimitConfig() || !limiter) throw new Error();
    const result = await limiter.limit(key);
    if (result.reason !== "timeout") return result.success;
  } catch {
    // Never expose connection details or treat an outage as confirmed quota.
  }
  throw new Error(RATE_LIMIT_UNAVAILABLE);
}
