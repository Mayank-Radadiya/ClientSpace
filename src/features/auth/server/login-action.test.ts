import { beforeEach, expect, it, vi } from "vitest";
import { loginAction } from "./actions";

const mocks = vi.hoisted(() => ({
  context: vi.fn(),
  redirect: vi.fn(),
  setActiveOrg: vi.fn(),
  signIn: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/trpc/init", () => ({ createTRPCContext: mocks.context }));
vi.mock("@/lib/auth/orgSwitcher", () => ({ setActiveOrg: mocks.setActiveOrg }));
vi.mock("@/lib/auth/invalidateUserCache", () => ({}));
vi.mock("@/lib/authAudit", () => ({ logAuthEvent: vi.fn() }));
vi.mock("@/lib/rateLimit", () => ({
  checkAccountLockout: async () => false,
  authRateLimit: { limit: async () => ({ success: true }) },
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
  mocks.context.mockResolvedValue({ orgId: "workspace" });
  mocks.signIn.mockResolvedValue({ error: null });
  mocks.redirect.mockImplementation(() => {
    throw new Error("redirect");
  });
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
