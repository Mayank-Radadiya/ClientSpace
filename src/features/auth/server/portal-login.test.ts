import { beforeEach, expect, it, vi } from "vitest";
import { loginAction } from "./actions";

const auth = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  signOut: vi.fn(),
  context: vi.fn(),
  headers: vi.fn(),
  setActiveOrg: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: auth.headers }));
vi.mock("next/navigation", () => ({ redirect: auth.redirect }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth }),
}));
vi.mock("@/lib/trpc/init", () => ({ createTRPCContext: auth.context }));
vi.mock("@/lib/auth/orgSwitcher", () => ({ setActiveOrg: auth.setActiveOrg }));
vi.mock("@/lib/rateLimit", () => ({
  authRateLimit: { limit: async () => ({ success: true }) },
  checkAccountLockout: async () => false,
  clearAccountLockout: async () => {},
}));
vi.mock("@/lib/authAudit", () => ({ logAuthEvent: async () => {} }));

const redirectSignal = new Error("NEXT_REDIRECT");
const orgId = "0f2e9d1a-1392-413a-998b-854a012fb4c8";
function signIn(next?: string) {
  const data = new FormData();
  data.set("email", "client@example.test");
  data.set("password", "not-a-real-password");
  if (next) data.set("next", next);
  return loginAction({}, data);
}

beforeEach(() => {
  vi.resetAllMocks();
  auth.headers.mockResolvedValue(
    new Headers({ "x-custom-domain": "portal.agency.test" }),
  );
  auth.signInWithPassword.mockResolvedValue({ error: null });
  auth.redirect.mockImplementation(() => {
    throw redirectSignal;
  });
});

it("keeps existing sessions when the portal rejects the new sign-in", async () => {
  const sessions = new Set(["desktop", "portal"]);
  auth.context.mockResolvedValue(null);
  auth.signOut.mockImplementation(async ({ scope } = { scope: "global" }) => {
    if (scope === "local") sessions.delete("portal");
    else sessions.clear();
    return { error: null };
  });
  await expect(signIn()).resolves.toMatchObject({
    error: expect.stringContaining("does not have access"),
  });
  expect([...sessions]).toEqual(["desktop"]);
});

it("continues to the custom portal resource after sign-in", async () => {
  auth.context.mockResolvedValue({ orgId, role: "client" });
  await expect(
    signIn("/portal/invoices/invoice?from=email#total"),
  ).rejects.toBe(redirectSignal);
  expect(auth.redirect).toHaveBeenCalledWith(
    "/portal/invoices/invoice?from=email#total",
  );
});

it("continues to workspace selection after signing into the first-party app", async () => {
  auth.headers.mockResolvedValue(new Headers());
  auth.context.mockResolvedValue({ orgId: "another-org", role: "owner" });
  const next = `/switch-org/open?orgId=${orgId}&next=%2Fportal%2Finvoices`;
  await expect(signIn(next)).rejects.toBe(redirectSignal);
  expect(auth.redirect).toHaveBeenCalledWith(next);
});

it("retains the path, search and fragment through Next's semicolon-delimited redirect", async () => {
  auth.context.mockResolvedValue({ orgId, role: "client" });
  await expect(signIn("/portal/invoices/a;b?from=c;d#e;f")).rejects.toBe(
    redirectSignal,
  );
  expect(auth.redirect).toHaveBeenCalledWith(
    "/portal/invoices/a%3Bb?from=c%3Bd#e%3Bf",
  );
});

it("rejects a malformed custom-host return path", async () => {
  auth.context.mockResolvedValue({ orgId, role: "client" });
  await expect(signIn("/portal/%5c/private")).rejects.toBe(redirectSignal);
  expect(auth.redirect).toHaveBeenCalledWith("/portal");
});
