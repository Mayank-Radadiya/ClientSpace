import { afterEach, expect, it, vi } from "vitest";
import { limitProjectTemplateMutation } from "./rate-limit";

const limit = vi.hoisted(() => vi.fn());
vi.mock("@upstash/ratelimit", () => ({
  Ratelimit: class {
    static slidingWindow() {}
    limit = limit;
  },
}));
vi.mock("@/lib/redis", () => ({
  getRedis: () => ({}),
  getRedisKey: (key: string) => key,
}));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  limit.mockReset();
});

it("limits repeated writes when Redis is unconfigured and resets after a minute", async () => {
  vi.stubEnv("UPSTASH_REDIS_REST_URL", undefined);
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", undefined);
  vi.useFakeTimers();
  for (let i = 0; i < 30; i++) await limitProjectTemplateMutation("local-user");
  await expect(
    limitProjectTemplateMutation("local-user"),
  ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
  await expect(
    limitProjectTemplateMutation("other-user"),
  ).resolves.toBeUndefined();
  vi.advanceTimersByTime(60_000);
  await expect(
    limitProjectTemplateMutation("local-user"),
  ).resolves.toBeUndefined();
});

it("blocks mutations if configured Redis throws", async () => {
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example.invalid");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "fixture");
  limit.mockRejectedValue(new Error("service error"));
  await expect(
    limitProjectTemplateMutation("remote-user"),
  ).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
});

it("blocks mutations on a fail-open Redis timeout response", async () => {
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example.invalid");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "fixture");
  limit.mockResolvedValue({ success: true, reason: "timeout" });
  await expect(
    limitProjectTemplateMutation("remote-user"),
  ).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
});
