import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getInvitationByToken, reserveInvitationByToken } from "./queries";

const mocks = vi.hoisted(() => ({ limit: vi.fn(), pool: vi.fn() }));
const requestHeaders = new Headers();
vi.mock("next/headers", () => ({ headers: async () => requestHeaders }));
vi.mock("@/lib/rateLimit", () => ({
  tokenValidationRateLimitRedis: mocks.limit,
}));
vi.mock("@/db/pool", () => ({ pool: mocks.pool }));
beforeEach(() => {
  vi.resetAllMocks();
  for (const header of [...requestHeaders.keys()])
    requestHeaders.delete(header);
  vi.stubEnv("VERCEL", "");
  vi.stubEnv("TRUSTED_PROXY_IP_HEADER", "");
  vi.stubEnv("TRUST_PROXY_X_FORWARDED_FOR", "");
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.invalid");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "fixture");
  mocks.pool.mockResolvedValue([]);
});
afterEach(() => vi.unstubAllEnvs());

it.each([
  [false, "unknown"],
  [true, "192.0.2.1"],
])(
  "applies the expected token quota with proxy trust set to %s",
  async (trust, ip) => {
    vi.stubEnv("TRUST_PROXY_X_FORWARDED_FOR", String(trust));
    requestHeaders.set("x-forwarded-for", "192.0.2.99, 192.0.2.1");
    requestHeaders.set("x-real-ip", "192.0.2.98");
    requestHeaders.set("cf-connecting-ip", "192.0.2.97");
    mocks.limit.mockResolvedValue(false);

    await expect(getInvitationByToken("token")).resolves.toBeNull();
    await expect(
      reserveInvitationByToken("token", "client@example.test"),
    ).resolves.toBeNull();
    expect(mocks.limit.mock.calls).toEqual([[ip], [ip]]);
    expect(mocks.pool).not.toHaveBeenCalled();
  },
);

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

it("stamps new leases and makes interrupted pre-lease claims recoverable", async () => {
  mocks.limit.mockResolvedValue(true);
  const reservation = { reservationVersion: "10" };
  mocks.pool.mockResolvedValueOnce([reservation]);
  await expect(
    reserveInvitationByToken("token", "client@example.test"),
  ).resolves.toEqual(reservation);
  const statement = mocks.pool.mock.calls[0]?.[0].join("?");
  expect(statement).toContain("SET status = 'in_use', reserved_at = now()");
  expect(statement).toContain("invitation.reserved_at IS NULL");
  expect(statement).toContain("invitation.reserved_at <=");
  expect(statement).toContain("invitation.accepted_at IS NULL");
  expect(statement).toContain("invitation.expires_at > now()");
  expect(statement).toContain("invitation.xmin::text");
});

it("joins client details only when the invitation matches their tenant and email", async () => {
  mocks.limit.mockResolvedValue(true);

  await getInvitationByToken("token");

  const statement = mocks.pool.mock.calls[0]?.[0].join("?");
  expect(statement).toMatch(
    /INNER JOIN clients c ON i\.client_id = c\.id\s+AND c\.org_id = i\.org_id\s+AND lower\(c\.email\) = lower\(i\.email\)/,
  );
});
