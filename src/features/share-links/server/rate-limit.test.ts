import { afterEach, beforeEach, expect, it, vi } from "vitest";

const limit = vi.hoisted(() => vi.fn());
vi.mock("@upstash/ratelimit", () => ({
  Ratelimit: class {
    static slidingWindow = vi.fn();
    limit = limit;
  },
}));

beforeEach(() => {
  vi.resetModules();
  limit.mockReset();
  vi.stubEnv("UPSTASH_REDIS_REST_URL", undefined);
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

it("limits all endpoint budgets independently and resets the local window", async () => {
  const { allowShareRequest } = await import("./rate-limit");
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2030-01-01T00:00:00Z"));

  async function expectLimit(
    kind: Parameters<typeof allowShareRequest>[0],
    allowed: number,
  ) {
    for (let index = 0; index < allowed; index++) {
      await expect(allowShareRequest(kind, "source")).resolves.toBe(true);
    }
    await expect(allowShareRequest(kind, "source")).resolves.toBe(false);
  }

  await expectLimit("lookup", 30);
  await expectLimit("password", 5);
  await expectLimit("password-link", 15);
  await expectLimit("download", 15);
  vi.advanceTimersByTime(10 * 60_000);
  await expect(allowShareRequest("password", "source")).resolves.toBe(true);
});

it("honors the configured service's decisions and denies timeout and network failures", async () => {
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example.invalid");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "test-configuration");
  limit
    .mockResolvedValueOnce({ success: true })
    .mockResolvedValueOnce({ success: false })
    .mockResolvedValueOnce({ success: true, reason: "timeout" })
    .mockRejectedValueOnce(new Error("network failure"));
  const { allowShareRequest } = await import("./rate-limit");

  for (const allowed of [true, false, false, false]) {
    await expect(allowShareRequest("download", "source")).resolves.toBe(
      allowed,
    );
  }
});

it("denies requests if Upstash is only partially configured", async () => {
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example.invalid");
  const { allowShareRequest } = await import("./rate-limit");
  await expect(allowShareRequest("lookup", "source")).resolves.toBe(false);
});

it("ignores untrusted forwarding headers and accepts platform-supplied addresses", async () => {
  const { shareRequestIdentity } = await import("./rate-limit");
  const headers = new Headers({
    "x-forwarded-for": "198.51.100.1",
    "x-vercel-forwarded-for": "203.0.113.2",
  });
  vi.stubEnv("VERCEL", undefined);
  expect(shareRequestIdentity(headers)).toBe("unknown");
  vi.stubEnv("VERCEL", "1");
  expect(shareRequestIdentity(headers)).toBe("203.0.113.2");
});
