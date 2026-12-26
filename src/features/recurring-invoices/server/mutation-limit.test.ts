import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enforceRecurringMutationLimit } from "./mutation-limit";

const redis = vi.hoisted(() => ({
  evaluate: vi.fn(),
  getClient: vi.fn(),
}));
vi.mock("@/lib/redis", () => ({
  getRedis: redis.getClient,
  getRedisKey: (key: string) => key,
}));

describe("recurring invoice mutation quota", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    redis.getClient.mockReturnValue({ eval: redis.evaluate });
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example.test");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "fixture");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("uses the configured quota and denies writes when it is exhausted", async () => {
    redis.evaluate.mockResolvedValueOnce(1).mockResolvedValueOnce(0);
    await expect(
      enforceRecurringMutationLimit("actor"),
    ).resolves.toBeUndefined();
    await expect(enforceRecurringMutationLimit("actor")).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
    });
    expect(redis.evaluate).toHaveBeenCalledTimes(2);
  });

  it("fails closed when the configured Redis request errors", async () => {
    redis.evaluate.mockRejectedValue(new Error("Unavailable"));
    await expect(enforceRecurringMutationLimit("actor")).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
    });
  });

  it("fails closed when the configured Redis request does not settle", async () => {
    vi.useFakeTimers();
    redis.evaluate.mockImplementation(() => new Promise(() => {}));
    const result = expect(
      enforceRecurringMutationLimit("actor"),
    ).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
    });
    await vi.advanceTimersByTimeAsync(1_000);
    await result;
    expect(redis.evaluate).toHaveBeenCalledOnce();
  });

  it("bounds local storage without discarding active quotas", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
    const clock = vi.spyOn(Date, "now").mockReturnValue(60_000);
    for (let index = 0; index < 1024; index++) {
      await enforceRecurringMutationLimit(`actor-${index}`);
    }
    await expect(
      enforceRecurringMutationLimit("overflow"),
    ).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
    });
    await expect(
      enforceRecurringMutationLimit("actor-0"),
    ).resolves.toBeUndefined();
    clock.mockReturnValue(120_000);
    await expect(
      enforceRecurringMutationLimit("overflow"),
    ).resolves.toBeUndefined();
    expect(redis.getClient).not.toHaveBeenCalled();
  });
});
