import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";
import { canManageRecurringInvoices } from "./access";

const { currentRequest } = vi.hoisted(() => ({
  currentRequest: vi.fn<() => NextRequest>(),
}));
vi.mock("next/headers", () => ({
  cookies: async () => currentRequest().cookies,
  headers: async () => currentRequest().headers,
}));
vi.mock("@/db/createDrizzleClient", () => ({ withRLS: vi.fn() }));

const orgId = "00000000-0000-4000-8000-000000000001";

it.each([
  ["unrelated_active_org_id=%FF", true],
  [`active_org_id=${orgId}`, true],
  ["active_org_id=different-workspace", false],
  ["theme=dark; active_org_id=%E0%A4%A; other=ok", false],
  ["active_org_id=%FF", false],
])("checks manager access when Cookie is %s", async (cookie, expected) => {
  currentRequest.mockReturnValue(
    new NextRequest("https://app.example.test", { headers: { cookie } }),
  );
  await expect(
    canManageRecurringInvoices({ role: "owner", userId: "user", orgId }),
  ).resolves.toBe(expected);
});
