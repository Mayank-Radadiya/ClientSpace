import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { allowSurveyRequest } from "./rate-limit";

vi.mock("@/lib/redis", () => ({
  getRedis: () => {
    throw new Error("Redis unavailable");
  },
}));

beforeEach(() => {
  vi.stubEnv("UPSTASH_REDIS_REST_URL", undefined);
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

it("limits a submission source locally and resets it after the window", async () => {
  vi.useFakeTimers();
  for (let attempt = 0; attempt < 5; attempt++) {
    await expect(allowSurveyRequest("submit", "192.0.2.1")).resolves.toBe(true);
  }
  await expect(allowSurveyRequest("submit", "192.0.2.1")).resolves.toBe(false);
  await expect(allowSurveyRequest("view", "192.0.2.1")).resolves.toBe(true);
  vi.advanceTimersByTime(10 * 60_000);
  await expect(allowSurveyRequest("submit", "192.0.2.1")).resolves.toBe(true);
});

it("fails closed when configured Redis fails instead of allowing a local attempt", async () => {
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example.test");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "fixture");
  await expect(allowSurveyRequest("submit", "192.0.2.2")).resolves.toBe(false);
});
