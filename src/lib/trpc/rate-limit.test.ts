import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createTRPCRouter, rateLimitedProcedure } from "./init";

const mocks = vi.hoisted(() => ({ limit: vi.fn(), mutate: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ authorization: "Bearer fixture" }),
}));
vi.mock("@/lib/auth/getCachedUser", () => ({
  getCachedUser: async () => ({ id: "user" }),
}));
vi.mock("@/lib/auth/orgSwitcher", () => ({
  getActiveOrgId: async () => "org",
}));
vi.mock("@/lib/auth/getOrgMemberships", () => ({
  getOrgMemberships: async () => [
    { orgId: "org", role: "owner", organization: { name: "Org", slug: "org" } },
  ],
}));
vi.mock("@/lib/redis", () => ({ mutationRateLimiter: { limit: mocks.limit } }));
const caller = createTRPCRouter({
  write: rateLimitedProcedure.mutation(() => {
    mocks.mutate();
    return "written";
  }),
}).createCaller({
  userId: "user",
  orgId: "org",
  role: "owner",
  availableOrgs: [],
});
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.invalid");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "fixture");
});
afterEach(() => vi.unstubAllEnvs());
it.each(["timeout", "exception", "unconfigured production"])(
  "does not mutate during %s",
  async (failure) => {
    mocks.limit.mockResolvedValue({ success: true, reason: "timeout" });
    if (failure === "exception")
      mocks.limit.mockRejectedValue(new Error("secret Redis URL"));
    if (failure === "unconfigured production") {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
      vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
      mocks.limit.mockResolvedValue({ success: true });
    }
    await expect(caller.write()).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
      message: "Service temporarily unavailable. Please try again shortly.",
    });
    expect(mocks.mutate).not.toHaveBeenCalled();
  },
);
it("reports a real quota hit separately", async () => {
  mocks.limit.mockResolvedValue({ success: false });
  await expect(caller.write()).rejects.toMatchObject({
    code: "TOO_MANY_REQUESTS",
  });
  expect(mocks.mutate).not.toHaveBeenCalled();
});
it("permits deliberately unconfigured local tests", async () => {
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
  await expect(caller.write()).resolves.toBe("written");
});
