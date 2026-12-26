import { beforeEach, expect, it, vi } from "vitest";
import OnboardingPage from "./page";

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  memberships: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: mocks.getUser } }),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => ({ value: "true" }) }),
}));
vi.mock("@/lib/auth/getOrgMemberships", () => ({
  getOrgMemberships: mocks.memberships,
}));
vi.mock("@/features/onboarding/components/CreateOrgForm", () => ({
  CreateOrganizationForm: () => null,
}));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getUser.mockResolvedValue({
    data: { user: { id: "user", app_metadata: { has_org: true } } },
  });
  mocks.redirect.mockImplementation(() => {
    throw new Error("redirect");
  });
});

it("shows onboarding when the cookie and metadata outlive membership", async () => {
  mocks.memberships.mockResolvedValue([]);

  expect((await OnboardingPage()).type).toBe("main");
  expect(mocks.memberships).toHaveBeenCalledWith("user");
  expect(mocks.redirect).not.toHaveBeenCalled();
});

it("redirects to the dashboard when a membership exists", async () => {
  mocks.memberships.mockResolvedValue([{ orgId: "workspace", role: "owner" }]);

  await expect(OnboardingPage()).rejects.toThrow("redirect");
  expect(mocks.redirect).toHaveBeenCalledExactlyOnceWith("/dashboard");
});

it("requires authentication before reading membership", async () => {
  mocks.getUser.mockResolvedValue({ data: { user: null } });

  await expect(OnboardingPage()).rejects.toThrow("redirect");
  expect(mocks.redirect).toHaveBeenCalledExactlyOnceWith("/login");
  expect(mocks.memberships).not.toHaveBeenCalled();
});
