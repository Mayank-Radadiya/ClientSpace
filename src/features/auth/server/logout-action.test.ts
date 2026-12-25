import { beforeEach, describe, expect, it, vi } from "vitest";
import { logoutAction } from "./actions";

const mocks = vi.hoisted(() => ({
  deleteCookie: vi.fn(),
  redirect: vi.fn(),
  signOut: vi.fn(),
  invalidateUserCache: vi.fn(),
  logAuthEvent: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({ delete: mocks.deleteCookie }),
}));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getSession: async () => ({
        data: { session: { access_token: "test-session-token" } },
      }),
      getUser: async () => ({ data: { user: { id: "test-user" } } }),
      signOut: mocks.signOut,
    },
  }),
}));
vi.mock("@/lib/trpc/init", () => ({}));
vi.mock("@/lib/rateLimit", () => ({}));
vi.mock("@/lib/redis", () => ({ blockToken: vi.fn() }));
vi.mock("@/lib/auth/invalidateUserCache", () => ({
  invalidateUserCache: mocks.invalidateUserCache,
}));
vi.mock("@/lib/authAudit", () => ({ logAuthEvent: mocks.logAuthEvent }));

const redirectSignal = new Error("NEXT_REDIRECT");

beforeEach(() => {
  vi.resetAllMocks();
  mocks.redirect.mockImplementation(() => {
    throw redirectSignal;
  });
});

describe("logoutAction", () => {
  it("returns a retryable error and preserves the session when sign-out fails", async () => {
    mocks.signOut.mockResolvedValue({
      error: new Error("Provider unavailable"),
    });

    await expect(logoutAction()).resolves.toEqual({
      error: "Could not sign out. Please try again.",
    });
    expect(mocks.signOut).toHaveBeenCalledOnce();
    expect(mocks.deleteCookie).not.toHaveBeenCalled();
    expect(mocks.invalidateUserCache).not.toHaveBeenCalled();
    expect(mocks.logAuthEvent).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("clears both workspace cookies and redirects after sign-out succeeds", async () => {
    mocks.signOut.mockResolvedValue({ error: null });

    await expect(logoutAction()).rejects.toBe(redirectSignal);

    expect(mocks.deleteCookie.mock.calls).toEqual([
      ["active_org_id"],
      ["has_org"],
    ]);
    expect(mocks.invalidateUserCache).toHaveBeenCalledWith(
      "test-session-token",
    );
    expect(mocks.logAuthEvent).toHaveBeenCalledWith({
      event: "logout",
      userId: "test-user",
    });
    expect(mocks.redirect).toHaveBeenCalledExactlyOnceWith("/login");
  });
});
