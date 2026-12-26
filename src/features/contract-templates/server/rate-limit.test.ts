import { afterEach, expect, it, vi } from "vitest";
import { limitLibraryMutation as check } from "./rate-limit";

const limit = vi.hoisted(() => vi.fn());
vi.mock("@/lib/redis", () => ({ getMutationRateLimiter: () => ({ limit }) }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
  limit.mockReset();
});

it("limits unconfigured mutations per user and releases expired windows", async () => {
  vi.stubEnv("UPSTASH_REDIS_REST_URL", undefined);
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", undefined);
  vi.useFakeTimers();
  for (let index = 0; index < 30; index++) await check("library-one");
  await expect(check("library-one")).rejects.toMatchObject({
    code: "TOO_MANY_REQUESTS",
  });
  await expect(check("library-two")).resolves.toBeUndefined();
  vi.advanceTimersByTime(60_001);
  await expect(check("library-one")).resolves.toBeUndefined();
});

it("closes mutations when configured Upstash returns an error or timeout", async () => {
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example.invalid");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "fixture");
  limit.mockRejectedValueOnce(new Error("Network failed"));
  limit.mockResolvedValueOnce({ success: true, reason: "timeout" });
  limit.mockResolvedValueOnce({ success: false });
  limit.mockResolvedValueOnce({ success: true });

  await expect(check("library-one")).rejects.toMatchObject({
    code: "SERVICE_UNAVAILABLE",
  });
  await expect(check("library-one")).rejects.toMatchObject({
    code: "SERVICE_UNAVAILABLE",
  });
  await expect(check("library-one")).rejects.toMatchObject({
    code: "TOO_MANY_REQUESTS",
  });
  await expect(check("library-one")).resolves.toBeUndefined();
});

it("closes mutations when Upstash has only part of its configuration", async () => {
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example.invalid");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", undefined);
  await expect(check("library-one")).rejects.toMatchObject({
    code: "SERVICE_UNAVAILABLE",
  });
});
