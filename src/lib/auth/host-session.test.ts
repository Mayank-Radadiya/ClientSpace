import { beforeEach, expect, it, vi } from "vitest";
import { getSessionContext } from "./session";
import { createTRPCContext } from "@/lib/trpc/init";

const { requestHeaders, getActiveOrgId, getOrgMemberships } = vi.hoisted(
  () => ({
    requestHeaders: vi.fn(),
    getActiveOrgId: vi.fn(),
    getOrgMemberships: vi.fn(),
  }),
);

vi.mock("next/headers", () => ({ headers: requestHeaders }));
vi.mock("./orgSwitcher", () => ({ getActiveOrgId }));
vi.mock("./getOrgMemberships", () => ({ getOrgMemberships }));
vi.mock("@/lib/auth/getCachedUser", () => ({
  getCachedUser: async () => ({ id: "user" }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "user" } } }) },
  }),
}));

const activeOrg = {
  orgId: "active-org",
  role: "owner",
  organization: { name: "Default agency", slug: "default" },
};
const hostOrg = {
  orgId: "portal-org",
  role: "client",
  organization: { name: "Portal agency", slug: "portal" },
};

beforeEach(() => {
  vi.resetAllMocks();
  requestHeaders.mockResolvedValue(
    new Headers({
      authorization: "Bearer fixture",
      "x-org-id": hostOrg.orgId,
    }),
  );
  getActiveOrgId.mockResolvedValue(activeOrg.orgId);
  getOrgMemberships.mockResolvedValue([activeOrg, hostOrg]);
});

it.each([getSessionContext, createTRPCContext])(
  "scopes %s to the verified host instead of the active-org cookie",
  async (readContext) => {
    await expect(readContext()).resolves.toMatchObject({
      orgId: hostOrg.orgId,
      role: "client",
    });
    expect(getActiveOrgId).not.toHaveBeenCalled();
  },
);

it.each([getSessionContext, createTRPCContext])(
  "does not let %s fall back to another org after host membership is revoked",
  async (readContext) => {
    getOrgMemberships.mockResolvedValue([activeOrg]);
    await expect(readContext()).resolves.toBeNull();
  },
);

it.each([getSessionContext, createTRPCContext])(
  "requires a client membership for portal page and action context",
  async (readContext) => {
    getOrgMemberships.mockResolvedValue([{ ...hostOrg, role: "owner" }]);
    await expect(readContext()).resolves.toBeNull();
  },
);
