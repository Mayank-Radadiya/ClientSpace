import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getInvitationByToken, reserveInvitationByToken } from "./queries";

const mocks = vi.hoisted(() => ({ limit: vi.fn(), pool: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/rateLimit", () => ({
  tokenValidationRateLimitRedis: mocks.limit,
}));
vi.mock("@/db/pool", () => ({ pool: mocks.pool }));
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.invalid");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "fixture");
  mocks.pool.mockResolvedValue([]);
});
afterEach(() => vi.unstubAllEnvs());
it.each(["production", "test"])(
  "does not bypass configured token quotas for unknown IP in %s",
  async (environment) => {
    vi.stubEnv("NODE_ENV", environment);
    mocks.limit.mockResolvedValue(false);
    await expect(getInvitationByToken("token")).resolves.toBeNull();
    await expect(
      reserveInvitationByToken("token", "client@example.test"),
    ).resolves.toBeNull();
    expect(mocks.pool).not.toHaveBeenCalled();
  },
);
it("does not query or expose limiter exceptions on token lookups", async () => {
  vi.stubEnv("NODE_ENV", "production");
  mocks.limit.mockRejectedValue(new Error("secret Redis URL"));
  await expect(getInvitationByToken("token")).resolves.toBeNull();
  await expect(
    reserveInvitationByToken("token", "client@example.test"),
  ).resolves.toBeNull();
  expect(mocks.pool).not.toHaveBeenCalled();
});
