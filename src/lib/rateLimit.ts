import { Ratelimit } from "@upstash/ratelimit";
import { redis } from "./redis";
import {
  checkSharedRateLimit,
  protectRateLimiter,
  hasRedisRateLimitConfig,
  usesLocalRateLimitFallback,
  RATE_LIMIT_UNAVAILABLE,
} from "./rate-limit-availability";

export const authRateLimit = protectRateLimiter(
  () =>
    new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(5, "60 s"),
      analytics: true,
      prefix: "ratelimit:auth",
    }),
);

export const signupRateLimit = protectRateLimiter(
  () =>
    new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(3, "60 s"),
      analytics: true,
      prefix: "ratelimit:signup",
    }),
);

export const passwordResetRateLimit = protectRateLimiter(
  () =>
    new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(3, "300 s"),
      analytics: true,
      prefix: "ratelimit:passwordreset",
    }),
);

export const passwordResetEmailRateLimit = protectRateLimiter(
  () =>
    new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(15, "300 s"),
      analytics: true,
      prefix: "ratelimit:passwordreset:email",
    }),
);

export const contractSignRateLimit = protectRateLimiter(
  () =>
    new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(5, "600 s"),
      analytics: true,
      prefix: "ratelimit:contractsign",
    }),
);

const lockoutSeconds = 900;
const ipFailureLimit = 5;
const emailFailureLimit = 20;

function loginBuckets(email: string, ip: string) {
  const normalized = email.toLowerCase();
  return [
    `lockout:email-ip:${normalized}:${ip}`,
    `lockout:email:${normalized}`,
  ] as const;
}

/** Check the requesting IP and the aggregate email lockout. */
export async function checkAccountLockout(
  email: string,
  ip = "unknown",
): Promise<boolean> {
  if (usesLocalRateLimitFallback()) return false;
  if (!hasRedisRateLimitConfig()) throw new Error(RATE_LIMIT_UNAVAILABLE);
  try {
    const results = await Promise.all(
      loginBuckets(email, ip).map((key) => redis.get(`${key}:locked`)),
    );
    return results.some((result) => result === "1" || result === 1);
  } catch {
    throw new Error(RATE_LIMIT_UNAVAILABLE);
  }
}

async function countLoginFailure(key: string, limit: number): Promise<boolean> {
  const counter = `${key}:failures`;
  const attempts = await redis.incr(counter);
  if (attempts === 1) await redis.expire(counter, lockoutSeconds);
  if (attempts < limit) return false;
  await redis.setex(`${key}:locked`, lockoutSeconds, "1");
  await redis.del(counter);
  return true;
}

/** Record a failed login against both limits so distributed attempts are bounded. */
export async function recordFailedLogin(
  email: string,
  ip = "unknown",
): Promise<boolean> {
  if (usesLocalRateLimitFallback()) return false;
  if (!hasRedisRateLimitConfig()) throw new Error(RATE_LIMIT_UNAVAILABLE);
  const [ipKey, emailKey] = loginBuckets(email, ip);
  try {
    const locked = await Promise.all([
      countLoginFailure(ipKey, ipFailureLimit),
      countLoginFailure(emailKey, emailFailureLimit),
    ]);
    return locked.some(Boolean);
  } catch {
    throw new Error(RATE_LIMIT_UNAVAILABLE);
  }
}

/** Clear failures for the successful source while retaining the distributed ceiling. */
export async function clearAccountLockout(
  email: string,
  ip = "unknown",
): Promise<void> {
  if (usesLocalRateLimitFallback()) return;
  const [ipKey] = loginBuckets(email, ip);
  try {
    await redis.del(`${ipKey}:locked`, `${ipKey}:failures`);
  } catch {
    // A cleanup failure must not interrupt a successful login.
  }
}

export const RATE_LIMIT_ERROR = "Too many attempts. Please try again later.";
export const ACCOUNT_LOCKED_ERROR =
  "Your account has been temporarily locked. Please try again later.";

export async function inviteRateLimitRedis(email: string): Promise<boolean> {
  return checkSharedRateLimit(
    () =>
      new Ratelimit({
        redis,
        limiter: Ratelimit.slidingWindow(5, "3600 s"),
        prefix: "ratelimit:invite",
      }),
    `invite:${email.toLowerCase()}`,
  );
}

export async function tokenValidationRateLimitRedis(
  ip: string,
): Promise<boolean> {
  return checkSharedRateLimit(
    () =>
      new Ratelimit({
        redis,
        limiter: Ratelimit.slidingWindow(10, "3600 s"),
        prefix: "ratelimit:token",
      }),
    `token:${ip}`,
  );
}
