import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { allowSurveyRequest, surveyRequestSource } from "./rate-limit";

vi.mock("@/lib/redis", () => ({
  getRedis: () => {
    throw new Error("Redis unavailable");
  },
}));

beforeEach(() => {
  vi.stubEnv("UPSTASH_REDIS_REST_URL", undefined);
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", undefined);
  vi.stubEnv("VERCEL", undefined);
  vi.stubEnv("SHARE_TRUSTED_PROXY_IP_HEADER", undefined);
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

it("shares one quota across spoofed forwarding addresses", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2030-01-01"));
  for (let attempt = 1; attempt <= 6; attempt++) {
    const headers = new Headers({
      "x-forwarded-for": `192.0.2.${attempt}, 203.0.113.1`,
      "x-vercel-forwarded-for": `192.0.2.${attempt}`,
    });
    await expect(
      allowSurveyRequest("submit", surveyRequestSource(headers)),
    ).resolves.toBe(attempt < 6);
  }
});

it("uses only Vercel's address on Vercel", () => {
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("SHARE_TRUSTED_PROXY_IP_HEADER", "X-Share-Client-IP");
  const headers = new Headers({
    "x-forwarded-for": "192.0.2.1",
    "x-share-client-ip": "192.0.2.2",
    "x-vercel-forwarded-for": "2001:db8::1",
  });
  expect(surveyRequestSource(headers)).toBe("2001:db8::1");
  headers.delete("x-vercel-forwarded-for");
  expect(surveyRequestSource(headers)).toBe("unknown");
});

it("accepts a configured proxy header only with one unscoped address", () => {
  const headers = new Headers({
    "x-forwarded-for": "192.0.2.1",
    "x-share-client-ip": "192.0.2.2",
  });
  vi.stubEnv("SHARE_TRUSTED_PROXY_IP_HEADER", "X-Forwarded-For");
  expect(surveyRequestSource(headers)).toBe("unknown");
  vi.stubEnv("SHARE_TRUSTED_PROXY_IP_HEADER", "X-Share-Client-IP");
  expect(surveyRequestSource(headers)).toBe("192.0.2.2");
  for (const invalid of [
    "192.0.2.2, 192.0.2.3",
    "fe80::1%en0",
    "192.0.2.2:1234",
  ]) {
    headers.set("x-share-client-ip", invalid);
    expect(surveyRequestSource(headers)).toBe("unknown");
  }
});
