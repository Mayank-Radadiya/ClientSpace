import { afterEach, expect, it, vi } from "vitest";
import { enforceDigestMutationLimit, requireDigestWorkspace } from "./access";

const { evalRedis } = vi.hoisted(() => ({ evalRedis: vi.fn() }));
vi.mock("@/lib/redis", () => ({
  getRedis: () => ({ eval: evalRedis }),
  getRedisKey: (key: string) => key,
}));

afterEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

it("uses a tighter local limit for model generation and resets the time window", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-21T00:00:00Z"));
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");

  for (let count = 0; count < 4; count++)
    await enforceDigestMutationLimit("actor", "generate");
  await expect(
    enforceDigestMutationLimit("actor", "generate"),
  ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
  await expect(
    enforceDigestMutationLimit("actor", "edit"),
  ).resolves.toBeUndefined();
  vi.setSystemTime(new Date("2026-12-21T00:01:00Z"));
  await expect(
    enforceDigestMutationLimit("actor", "generate"),
  ).resolves.toBeUndefined();
  expect(evalRedis).not.toHaveBeenCalled();
});

it("fails closed when configured Redis rejects", async () => {
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example.invalid");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "fixture");
  evalRedis.mockRejectedValueOnce(new Error("Offline"));

  await expect(
    enforceDigestMutationLimit("actor", "publish"),
  ).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
});

it("fails closed when configured Redis never returns", async () => {
  vi.useFakeTimers();
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example.invalid");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "fixture");
  evalRedis.mockImplementationOnce(() => new Promise(() => {}));

  const request = expect(
    enforceDigestMutationLimit("actor", "edit"),
  ).rejects.toMatchObject({
    code: "SERVICE_UNAVAILABLE",
  });
  await vi.advanceTimersByTimeAsync(1_000);
  await request;
});

it("rejects a workspace selection whose membership does not match the current role", () => {
  const orgId = "10000000-0000-4000-8000-000000000100";
  expect(() =>
    requireDigestWorkspace(
      {
        orgId,
        activeOrgId: orgId,
        userId: "actor",
        role: "owner",
        availableOrgs: [{ orgId, orgName: "A", orgSlug: "a", role: "member" }],
      },
      "team",
    ),
  ).toThrow();
});
