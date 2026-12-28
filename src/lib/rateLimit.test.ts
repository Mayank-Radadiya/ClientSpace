import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  authRateLimit,
  signupRateLimit,
  passwordResetRateLimit,
  contractSignRateLimit,
  checkAccountLockout,
  recordFailedLogin,
  inviteRateLimitRedis,
  tokenValidationRateLimitRedis,
} from "./rateLimit";

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  incr: vi.fn(),
  expire: vi.fn(),
  setex: vi.fn(),
  del: vi.fn(),
  limit: vi.fn(),
  construct: vi.fn(),
}));
vi.mock("./redis", () => ({ redis: mocks }));
vi.mock("@upstash/ratelimit", () => ({
  Ratelimit: class {
    constructor() {
      mocks.construct();
    }
    static slidingWindow = vi.fn();
    limit = mocks.limit;
  },
}));
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.invalid");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "fixture");
});
afterEach(() => vi.unstubAllEnvs());

it("sanitizes provider initialization failures in invitation and token helpers", async () => {
  mocks.construct.mockImplementation(() => {
    throw new Error("secret Redis URL");
  });
  await expect(inviteRateLimitRedis("test@example.test")).rejects.toThrow(
    "Service temporarily unavailable. Please try again shortly.",
  );
  await expect(tokenValidationRateLimitRedis("127.0.0.1")).rejects.toThrow(
    "Service temporarily unavailable. Please try again shortly.",
  );
});

it("does not allow token or invitation quotas on an Upstash timeout", async () => {
  mocks.limit.mockResolvedValue({ success: true, reason: "timeout" });
  await expect(inviteRateLimitRedis("test@example.test")).rejects.toThrow(
    /temporarily unavailable/i,
  );
  await expect(tokenValidationRateLimitRedis("127.0.0.1")).rejects.toThrow(
    /temporarily unavailable/i,
  );
});
it("fails closed on a configured lockout read failure", async () => {
  mocks.get.mockRejectedValue(new Error("secret Redis URL"));
  await expect(checkAccountLockout("test@example.test")).rejects.toThrow(
    "Service temporarily unavailable. Please try again shortly.",
  );
});
it.each(["incr", "expire", "setex", "del"] as const)(
  "fails closed on a configured lockout %s failure",
  async (operation) => {
    mocks.incr.mockResolvedValue(operation === "expire" ? 1 : 5);
    mocks[operation].mockRejectedValue(new Error("secret Redis URL"));
    await expect(recordFailedLogin("test@example.test")).rejects.toThrow(
      /temporarily unavailable/i,
    );
  },
);
it("fails closed in production without Redis configuration", async () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
  await expect(checkAccountLockout("test@example.test")).rejects.toThrow(
    /temporarily unavailable/i,
  );
  await expect(recordFailedLogin("test@example.test")).rejects.toThrow(
    /temporarily unavailable/i,
  );
});
it("preserves intentionally unconfigured local lockout behavior", async () => {
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
  await expect(checkAccountLockout("test@example.test")).resolves.toBe(false);
  await expect(recordFailedLogin("test@example.test")).resolves.toBe(false);
});

it.each([
  authRateLimit,
  signupRateLimit,
  passwordResetRateLimit,
  contractSignRateLimit,
])(
  "protects direct shared limiter calls on timeout and Redis error",
  async (limiter) => {
    mocks.limit.mockResolvedValueOnce({ success: true, reason: "timeout" });
    mocks.limit.mockRejectedValueOnce(new Error("secret Redis URL"));
    await expect(limiter.limit("actor")).rejects.toThrow(
      "Service temporarily unavailable. Please try again shortly.",
    );
    await expect(limiter.limit("actor")).rejects.toThrow(
      "Service temporarily unavailable. Please try again shortly.",
    );
  },
);

it("isolates login failures by IP until the higher per-email ceiling is reached", async () => {
  const counters = new Map<string, number>();
  const lockouts = new Map<string, string>();
  mocks.incr.mockImplementation(async (key: string) => {
    const count = (counters.get(key) ?? 0) + 1;
    counters.set(key, count);
    return count;
  });
  mocks.del.mockImplementation(async (key: string) => {
    counters.delete(key);
  });
  mocks.setex.mockImplementation(
    async (key: string, _seconds: number, value: string) => {
      lockouts.set(key, value);
    },
  );
  mocks.get.mockImplementation(
    async (key: string) => lockouts.get(key) ?? null,
  );
  const email = "member@example.test";
  for (let i = 0; i < 5; i++) await recordFailedLogin(email, "192.0.2.1");
  expect(await checkAccountLockout(email, "192.0.2.1")).toBe(true);
  expect(await checkAccountLockout(email, "192.0.2.2")).toBe(false);
  for (let i = 0; i < 15; i++)
    await recordFailedLogin(email, "192.0.2." + (i + 2));
  expect(await checkAccountLockout(email, "192.0.2.20")).toBe(true);
});
