import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { loginAction } from "./actions";

const mocks = vi.hoisted(() => ({
  context: vi.fn(),
  redirect: vi.fn(),
  setActiveOrg: vi.fn(),
  signIn: vi.fn(),
  limit: vi.fn(),
  lockout: vi.fn(),
  failedLogin: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/trpc/init", () => ({ createTRPCContext: mocks.context }));
vi.mock("@/lib/auth/orgSwitcher", () => ({ setActiveOrg: mocks.setActiveOrg }));
vi.mock("@/lib/auth/invalidateUserCache", () => ({}));
vi.mock("@/lib/authAudit", () => ({ logAuthEvent: vi.fn() }));
vi.mock("@/lib/rateLimit", () => ({
  checkAccountLockout: mocks.lockout,
  authRateLimit: { limit: mocks.limit },
  recordFailedLogin: mocks.failedLogin,
  clearAccountLockout: vi.fn(),
}));
vi.mock("@/lib/redis", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { signInWithPassword: mocks.signIn } }),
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
