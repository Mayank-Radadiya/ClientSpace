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
  vi.stubEnv("VERCEL", undefined);
  vi.stubEnv("SHARE_TRUSTED_PROXY_IP_HEADER", undefined);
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

it("uses only the platform-supplied address on Vercel", async () => {
  const { shareRequestIdentity } = await import("./rate-limit");
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("SHARE_TRUSTED_PROXY_IP_HEADER", "x-share-client-ip");

  const headers = new Headers({
    "x-forwarded-for": "198.51.100.1",
    "x-vercel-forwarded-for": "203.0.113.2",
    "x-share-client-ip": "192.0.2.3",
  });
  expect(shareRequestIdentity(headers)).toBe("203.0.113.2");
  headers.delete("x-vercel-forwarded-for");
  expect(shareRequestIdentity(headers)).toBe("unknown");
});

it("accepts a single address only from the configured self-hosted proxy header", async () => {
  const { shareRequestIdentity } = await import("./rate-limit");
  const headers = new Headers({
    "x-forwarded-for": "198.51.100.1",
    "x-vercel-forwarded-for": "203.0.113.2",
    "x-share-client-ip": "2001:db8::3",
  });

  expect(shareRequestIdentity(headers)).toBe("unknown");
  vi.stubEnv("SHARE_TRUSTED_PROXY_IP_HEADER", "X-Forwarded-For");
  expect(shareRequestIdentity(headers)).toBe("unknown");
  vi.stubEnv("SHARE_TRUSTED_PROXY_IP_HEADER", "bad header");
  expect(shareRequestIdentity(headers)).toBe("unknown");
  vi.stubEnv("SHARE_TRUSTED_PROXY_IP_HEADER", "X-Share-Client-IP");
  expect(shareRequestIdentity(headers)).toBe("2001:db8::3");
  for (const value of [
    "192.0.2.3, 203.0.113.2",
    "192.0.2.3:443",
    "fe80::1%eth0",
    "not-an-ip",
  ]) {
    headers.set("x-share-client-ip", value);
    expect(shareRequestIdentity(headers)).toBe("unknown");
  }
});

it("bounds unknown sources and keeps trusted visitors and token buckets independent", async () => {
  const { allowShareRequest, shareRequestIdentity } =
    await import("./rate-limit");
  vi.stubEnv("SHARE_TRUSTED_PROXY_IP_HEADER", "x-share-client-ip");
  const first = shareRequestIdentity(
    new Headers({ "x-share-client-ip": "192.0.2.1" }),
  );
  const second = shareRequestIdentity(
    new Headers({ "x-share-client-ip": "192.0.2.2" }),
  );
  const unknown = shareRequestIdentity(new Headers());
  const firstToken = "1".repeat(64);
  const secondToken = "2".repeat(64);

  for (let count = 0; count < 5; count++) {
    await expect(allowShareRequest("password", first)).resolves.toBe(true);
    await expect(allowShareRequest("password", unknown)).resolves.toBe(true);
  }
  await expect(allowShareRequest("password", first)).resolves.toBe(false);
  await expect(allowShareRequest("password", unknown)).resolves.toBe(false);
  await expect(allowShareRequest("password", second)).resolves.toBe(true);
  for (let count = 0; count < 15; count++) {
    await expect(allowShareRequest("password-link", firstToken)).resolves.toBe(
      true,
    );
  }
  await expect(allowShareRequest("password-link", firstToken)).resolves.toBe(
    false,
  );
  await expect(allowShareRequest("password-link", secondToken)).resolves.toBe(
    true,
  );
});
