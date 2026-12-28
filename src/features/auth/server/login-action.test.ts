import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { loginAction, resetPasswordAction } from "./actions";

const mocks = vi.hoisted(() => ({
  context: vi.fn(),
  redirect: vi.fn(),
  setActiveOrg: vi.fn(),
  signIn: vi.fn(),
  reset: vi.fn(),
  limit: vi.fn(),
  lockout: vi.fn(),
  failedLogin: vi.fn(),
}));

const incoming = new Headers();
vi.mock("next/headers", () => ({ headers: async () => incoming }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/trpc/init", () => ({ createTRPCContext: mocks.context }));
vi.mock("@/lib/auth/orgSwitcher", () => ({ setActiveOrg: mocks.setActiveOrg }));
vi.mock("@/lib/auth/invalidateUserCache", () => ({}));
vi.mock("@/lib/authAudit", () => ({ logAuthEvent: vi.fn() }));
vi.mock("@/lib/rateLimit", () => ({
  RATE_LIMIT_ERROR: "Too many attempts. Please try again later.",
  checkAccountLockout: mocks.lockout,
  authRateLimit: { limit: mocks.limit },
  passwordResetRateLimit: { limit: mocks.limit },
  passwordResetEmailRateLimit: { limit: mocks.limit },
  recordFailedLogin: mocks.failedLogin,
  clearAccountLockout: vi.fn(),
}));
vi.mock("@/lib/redis", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      signInWithPassword: mocks.signIn,
      resetPasswordForEmail: mocks.reset,
    },
  }),
}));

function signIn(next: string) {
  const form = new FormData();
  form.set("email", "member@example.test");
  form.set("password", "example-password");
  form.set("next", next);
  return loginAction({}, form);
}

beforeEach(() => {
  vi.resetAllMocks();
  incoming.delete("x-forwarded-for");
  incoming.delete("x-vercel-forwarded-for");
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.invalid");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "fixture");
  mocks.limit.mockResolvedValue({ success: true });
  mocks.lockout.mockResolvedValue(false);
  mocks.context.mockResolvedValue({ orgId: "workspace" });
  mocks.signIn.mockResolvedValue({ error: null });
  mocks.redirect.mockImplementation(() => {
    throw new Error("redirect");
  });
});

afterEach(() => vi.unstubAllEnvs());

it.each([
  "timeout",
  "exception",
  "lockout read",
  "lockout write",
  "production unconfigured",
])("returns a safe unavailable error on %s", async (failure) => {
  if (failure === "timeout")
    mocks.limit.mockResolvedValue({ success: true, reason: "timeout" });
  if (failure === "exception")
    mocks.limit.mockRejectedValue(new Error("secret Redis URL"));
  if (failure === "lockout read")
    mocks.lockout.mockRejectedValue(new Error("secret Redis URL"));
  if (failure === "lockout write") {
    mocks.signIn.mockResolvedValue({ error: new Error("Invalid credentials") });
    mocks.failedLogin.mockRejectedValue(new Error("secret Redis URL"));
  }
  if (failure === "production unconfigured") {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
  }
  await expect(signIn("/dashboard")).resolves.toEqual({
    error: "Service temporarily unavailable. Please try again shortly.",
  });
  if (failure !== "lockout write") expect(mocks.signIn).not.toHaveBeenCalled();
  expect(mocks.redirect).not.toHaveBeenCalled();
});

it.each([
  ["/portal/documents", "/portal/documents"],
  ["/%5c/example.invalid", "/dashboard"],
])("resolves the submitted return path %s", async (next, expected) => {
  await expect(signIn(next)).rejects.toThrow("redirect");
  expect(mocks.setActiveOrg).toHaveBeenCalledWith("workspace");
  expect(mocks.redirect).toHaveBeenCalledExactlyOnceWith(expected);
});

it("continues to onboarding if the user has no workspace", async () => {
  mocks.context.mockResolvedValue(null);

  await expect(signIn("/portal")).rejects.toThrow("redirect");
  expect(mocks.setActiveOrg).not.toHaveBeenCalled();
  expect(mocks.redirect).toHaveBeenCalledExactlyOnceWith("/onboarding");
});

it("uses the trusted request IP for account lockout and login quota", async () => {
  vi.stubEnv("VERCEL", "1");
  incoming.set("x-vercel-forwarded-for", "203.0.113.5");
  incoming.set("x-forwarded-for", "192.0.2.1");
  await expect(signIn("/dashboard")).rejects.toThrow("redirect");
  expect(mocks.lockout).toHaveBeenCalledWith(
    "member@example.test",
    "203.0.113.5",
  );
  expect(mocks.limit).toHaveBeenCalledWith("member@example.test:203.0.113.5");
});

it("scopes reset throttling by email and IP and keeps provider errors private", async () => {
  vi.stubEnv("VERCEL", "1");
  incoming.set("x-vercel-forwarded-for", "203.0.113.5");
  mocks.reset.mockResolvedValue({ error: { message: "provider details" } });
  const form = new FormData();
  form.set("email", "member@example.test");
  await expect(resetPasswordAction({}, form)).resolves.toEqual({
    error: "Could not request a password reset. Please try again.",
  });
  expect(mocks.limit.mock.calls).toEqual([
    ["member@example.test:203.0.113.5"],
    ["member@example.test"],
  ]);
});

it("does not send another password reset after the global email ceiling is reached", async () => {
  mocks.limit
    .mockResolvedValueOnce({ success: true })
    .mockResolvedValueOnce({ success: false });
  const form = new FormData();
  form.set("email", "MEMBER@example.test");
  await expect(resetPasswordAction({}, form)).resolves.toMatchObject({
    error: expect.stringMatching(/too many/i),
  });
  expect(mocks.limit.mock.calls).toEqual([
    ["member@example.test:unknown"],
    ["member@example.test"],
  ]);
  expect(mocks.reset).not.toHaveBeenCalled();
});
