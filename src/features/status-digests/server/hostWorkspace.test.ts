import { expect, it, vi } from "vitest";
import { createTRPCContext } from "@/lib/trpc/init";
import { requireDigestWorkspace } from "./access";

const tenant = vi.hoisted(() => ({
  host: "10000000-0000-4000-8000-000000000100",
  cookie: "20000000-0000-4000-8000-000000000200",
  user: "30000000-0000-4000-8000-000000000300",
}));

vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers({ authorization: "Bearer fixture", "x-org-id": tenant.host }),
}));
vi.mock("@/lib/auth/orgSwitcher", () => ({
  getActiveOrgId: async () => tenant.cookie,
}));
vi.mock("@/lib/auth/getCachedUser", () => ({
  getCachedUser: async () => ({ id: tenant.user }),
}));
vi.mock("@/lib/auth/getOrgMemberships", () => ({
  getOrgMemberships: async () => [
    {
      orgId: tenant.cookie,
      role: "client",
      organization: { name: "Other", slug: "other" },
    },
    {
      orgId: tenant.host,
      role: "client",
      organization: { name: "Host", slug: "host" },
    },
  ],
}));

it("uses the verified client host even when the cookie selects a different valid membership", async () => {
  const ctx = await createTRPCContext();
  expect(ctx).not.toBeNull();
  expect(requireDigestWorkspace(ctx!, "client")).toBe(
    `${tenant.host}/${tenant.user}/client`,
  );
  expect(() =>
    requireDigestWorkspace(
      ctx!,
      "client",
      `${tenant.cookie}/${tenant.user}/client`,
    ),
  ).toThrow();
});
