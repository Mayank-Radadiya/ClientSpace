import { expect, it, vi } from "vitest";
import { createTRPCContext } from "@/lib/trpc/init";
import { hasSelectedWorkspace } from "./workspace";

const hostOrg = "00000000-0000-4000-8000-000000000001";
const foreignOrg = "00000000-0000-4000-8000-000000000002";
const { activeCookie } = vi.hoisted(() => ({ activeCookie: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers({ authorization: "Bearer fixture", "x-org-id": hostOrg }),
}));
vi.mock("@/lib/auth/orgSwitcher", () => ({ getActiveOrgId: activeCookie }));
vi.mock("@/lib/auth/getCachedUser", () => ({
  getCachedUser: async () => ({ id: "00000000-0000-4000-8000-000000000003" }),
}));
vi.mock("@/lib/auth/getOrgMemberships", () => ({
  getOrgMemberships: async () => [
    {
      orgId: foreignOrg,
      role: "owner",
      organization: { name: "Other", slug: "other" },
    },
    {
      orgId: hostOrg,
      role: "client",
      organization: { name: "Portal", slug: "portal" },
    },
  ],
}));

it.each([undefined, foreignOrg])(
  "binds a verified portal host over the cookie %j",
  async (cookie) => {
    activeCookie.mockReturnValue(cookie);
    const ctx = await createTRPCContext();
    expect(ctx).toMatchObject({
      orgId: hostOrg,
      activeOrgId: hostOrg,
      role: "client",
    });
    expect(ctx && hasSelectedWorkspace(ctx)).toBe(true);
  },
);
