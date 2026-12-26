import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  limit: vi.fn(),
  status: vi.fn(),
  testSlack: vi.fn(),
}));
vi.mock("@upstash/ratelimit", () => ({
  Ratelimit: class {
    static fixedWindow = vi.fn();
    limit = mocks.limit;
  },
}));
vi.mock("@/lib/redis", () => ({ getRedis: vi.fn() }));
vi.mock("./slack", () => ({
  getSlackStatus: mocks.status,
  testSlackWebhook: mocks.testSlack,
}));

const ctx = {
  userId: "10000000-0000-4000-8000-000000000003",
  orgId: "10000000-0000-4000-8000-000000000001",
  activeOrgId: "10000000-0000-4000-8000-000000000001",
  role: "owner",
  availableOrgs: [
    {
      orgId: "10000000-0000-4000-8000-000000000001",
      orgName: "Fixture",
      orgSlug: "fixture",
      role: "owner",
    },
  ],
};

describe("webhook management authorization and rate limiting", () => {
  beforeEach(() => vi.resetAllMocks());
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    { activeOrgId: undefined },
    { activeOrgId: "invalid" },
    { activeOrgId: "10000000-0000-4000-8000-000000000002" },
    { role: "member" },
    { role: "client" },
    { availableOrgs: [] },
  ])("denies a request before exposing settings (%o)", async (overrides) => {
    const { canManageWebhooks } = await import("./router");
    expect(canManageWebhooks({ ...ctx, ...overrides })).toBe(false);
    expect(canManageWebhooks(ctx)).toBe(true);
  });

  it("limits mutations even without configured Upstash", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", undefined);
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", undefined);
    const { enforceWebhookMutationLimit } = await import("./router");
    const results = await Promise.allSettled(
      Array.from({ length: 32 }, () =>
        enforceWebhookMutationLimit({ ...ctx, userId: "fallback-fixture" }),
      ),
    );
    expect(results.some(({ status }) => status === "fulfilled")).toBe(true);
    const rejected = results.find((result) => result.status === "rejected");
    expect(rejected).toMatchObject({ reason: { code: "TOO_MANY_REQUESTS" } });
    expect(mocks.limit).not.toHaveBeenCalled();
  });

  it.each(["timeout", "error", "partially-configured"])(
    "fails closed when configured Upstash is unavailable (%s)",
    async (failure) => {
      vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example.invalid");
      vi.stubEnv(
        "UPSTASH_REDIS_REST_TOKEN",
        failure === "partially-configured" ? undefined : "test",
      );
      if (failure === "error")
        mocks.limit.mockRejectedValue(new Error("provider details"));
      else mocks.limit.mockResolvedValue({ success: true, reason: "timeout" });
      const { enforceWebhookMutationLimit } = await import("./router");
      await expect(enforceWebhookMutationLimit(ctx)).rejects.toMatchObject({
        code: "SERVICE_UNAVAILABLE",
      });
    },
  );
});
