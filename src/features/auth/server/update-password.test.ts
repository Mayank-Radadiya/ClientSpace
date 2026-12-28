import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { updatePasswordAction } from "./actions";

const mocks = vi.hoisted(() => ({
  updateUser: vi.fn(),
  signOut: vi.fn(),
  refreshSession: vi.fn(),
  blockToken: vi.fn(),
  limit: vi.fn(),
  invalidateUserCache: vi.fn(),
  logAuthEvent: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`Redirect to ${url}`);
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getSession: async () => ({
        data: { session: { access_token: previousToken } },
      }),
      getUser: async () => ({ data: { user: { id: "actor" } }, error: null }),
      signOut: mocks.signOut,
      refreshSession: mocks.refreshSession,
      updateUser: mocks.updateUser,
    },
  }),
}));
vi.mock("@/lib/trpc/init", () => ({}));
vi.mock("@/lib/rateLimit", () => ({
  RATE_LIMIT_ERROR: "Too many attempts. Please try again later.",
}));
vi.mock("@/lib/redis", () => ({
  blockToken: mocks.blockToken,
  getMutationRateLimiter: () => ({ limit: mocks.limit }),
}));
vi.mock("@/lib/auth/invalidateUserCache", () => ({
  invalidateUserCache: mocks.invalidateUserCache,
}));
vi.mock("@/lib/authAudit", () => ({ logAuthEvent: mocks.logAuthEvent }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.invalid");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "fixture");
  mocks.limit.mockResolvedValue({ success: true });
  mocks.updateUser.mockResolvedValue({ error: null });
  mocks.signOut.mockResolvedValue({ error: null });
  mocks.blockToken.mockResolvedValue(true);
  mocks.refreshSession.mockResolvedValue({
    data: { session: { access_token: nextToken } },
    error: null,
  });
});

afterEach(() => vi.unstubAllEnvs());

const expiry = Math.floor(Date.now() / 1000) + 300;
const claims = Buffer.from(
  JSON.stringify({ exp: expiry, jti: "previous-id" }),
).toString("base64url");
const previousToken = `header.${claims}.signature123`;
const nextClaims = Buffer.from(
  JSON.stringify({ exp: expiry, jti: "next-id" }),
).toString("base64url");
const nextToken = `header.${nextClaims}.signature123`;
const password = "New-password123!";

function update(confirmation: string) {
  const data = new FormData();
  data.set("password", password);
  data.set("confirmPassword", confirmation);
  return updatePasswordAction({}, data);
}

it("returns confirmed success to the form after saving and invalidating the session cache", async () => {
  await expect(update(password)).resolves.toEqual({ success: true });
  expect(mocks.updateUser).toHaveBeenCalledExactlyOnceWith({ password });
  expect(mocks.invalidateUserCache).toHaveBeenCalledExactlyOnceWith(
    previousToken,
  );
  expect(mocks.signOut).toHaveBeenCalledWith({ scope: "others" });
  expect(mocks.refreshSession).toHaveBeenCalledOnce();
  expect(mocks.blockToken).toHaveBeenCalledWith("previous-id", expiry * 1000);
  expect(mocks.logAuthEvent).toHaveBeenCalledWith(
    expect.objectContaining({ metadata: { success: true } }),
  );
});

it("keeps field validation when the passwords do not match", async () => {
  await expect(update("different-password")).resolves.toMatchObject({
    fieldErrors: { confirmPassword: expect.any(Array) },
  });
  expect(mocks.updateUser).not.toHaveBeenCalled();
});

it("stops before updating the password when the user has exhausted the mutation quota", async () => {
  mocks.limit.mockResolvedValue({ success: false });
  await expect(update(password)).resolves.toEqual({
    error: expect.stringMatching(/too many/i),
  });
  expect(mocks.updateUser).not.toHaveBeenCalled();
});

it("still revokes the previous token if the provider cannot revoke other sessions", async () => {
  mocks.signOut.mockResolvedValue({ error: new Error("provider details") });
  await expect(update(password)).resolves.toEqual({
    error: "Password changed. Sign in again to continue.",
  });
  expect(mocks.blockToken).toHaveBeenCalledWith("previous-id", expiry * 1000);
  expect(mocks.invalidateUserCache).toHaveBeenCalledWith(previousToken);
});
