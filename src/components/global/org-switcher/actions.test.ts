import { beforeEach, expect, it, vi } from "vitest";
import { switchOrgAction } from "./actions";

const mocks = vi.hoisted(() => ({
  createTRPCContext: vi.fn(),
  setActiveOrg: vi.fn(),
  revalidatePath: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("@/lib/trpc/init", () => ({
  createTRPCContext: mocks.createTRPCContext,
}));
vi.mock("@/lib/auth/orgSwitcher", () => ({
  setActiveOrg: mocks.setActiveOrg,
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));

const orgId = "10000000-0000-4000-8000-000000000001";
const otherOrgId = "10000000-0000-4000-8000-000000000002";

beforeEach(() => vi.resetAllMocks());

it("confirms a single team workspace and returns to Pulse Analytics", async () => {
  mocks.createTRPCContext.mockResolvedValue({
    orgId,
    role: "member",
    availableOrgs: [{ orgId, role: "member" }],
  });

  await switchOrgAction(orgId, "/analytics/pulse");

  expect(mocks.setActiveOrg).toHaveBeenCalledExactlyOnceWith(orgId);
  expect(mocks.redirect).toHaveBeenCalledExactlyOnceWith("/analytics/pulse");
});

it.each([
  { orgId, role: "client" },
  { orgId: otherOrgId, role: "owner" },
])(
  "denies Pulse confirmation when the target lacks a team membership",
  async (membership) => {
    mocks.createTRPCContext.mockResolvedValue({
      orgId: membership.orgId,
      role: membership.role,
      availableOrgs: [membership],
    });

    await expect(switchOrgAction(orgId, "/analytics/pulse")).rejects.toThrow();
    expect(mocks.setActiveOrg).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  },
);

it("keeps the regular client workspace switch pointed at the portal", async () => {
  mocks.createTRPCContext.mockResolvedValue({
    orgId,
    role: "client",
    availableOrgs: [{ orgId, role: "client" }],
  });

  await switchOrgAction(orgId);
  expect(mocks.setActiveOrg).toHaveBeenCalledExactlyOnceWith(orgId);
  expect(mocks.redirect).toHaveBeenCalledExactlyOnceWith("/portal");
});
