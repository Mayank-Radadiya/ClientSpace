import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getMutationRateLimiter, mutationRateLimiter } from "./redis";

const limit = vi.hoisted(() => vi.fn());
vi.mock("@upstash/redis", () => ({ Redis: { fromEnv: () => ({}) } }));
vi.mock("@upstash/ratelimit", () => ({
  Ratelimit: class {
    static slidingWindow = vi.fn();
    limit = limit;
  },
}));
beforeEach(() => {
  limit.mockReset();
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.invalid");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "fixture");
});
afterEach(() => vi.unstubAllEnvs());

it("rejects partially configured Redis outside production", async () => {
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
  await expect(getMutationRateLimiter().limit("actor")).rejects.toThrow(
    /temporarily unavailable/i,
  );
});
it.each(["getter", "export"])(
  "guards direct mutation quota calls through the %s",
  async (source) => {
    const limiter =
      source === "getter" ? getMutationRateLimiter() : mutationRateLimiter;
    limit.mockResolvedValueOnce({ success: true, reason: "timeout" });
    limit.mockRejectedValueOnce(new Error("secret Redis URL"));
    await expect(limiter.limit("actor")).rejects.toThrow(
      "Service temporarily unavailable. Please try again shortly.",
    );
    await expect(limiter.limit("actor")).rejects.toThrow(
      "Service temporarily unavailable. Please try again shortly.",
    );
  },
);
it("denies missing Redis in production even after a limiter has been cached", async () => {
  limit.mockResolvedValue({ success: true });
  await expect(getMutationRateLimiter().limit("actor")).resolves.toMatchObject({
    success: true,
  });
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
  await expect(getMutationRateLimiter().limit("actor")).rejects.toThrow(
    /temporarily unavailable/i,
  );
});
