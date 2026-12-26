import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "./route";

const { getUser, memberships, setActiveOrg } = vi.hoisted(() => ({
  getUser: vi.fn(),
  memberships: vi.fn(),
  setActiveOrg: vi.fn(),
}));

vi.mock("@/lib/auth/getUser", () => ({ getUser }));
vi.mock("@/lib/auth/getOrgMemberships", () => ({
  getOrgMemberships: memberships,
}));
vi.mock("@/lib/auth/orgSwitcher", () => ({ setActiveOrg }));

const firstOrg = "10000000-0000-4000-8000-000000000001";
const targetOrg = "10000000-0000-4000-8000-000000000002";
const next = "/portal/invoices/example?from=email#total";

function request(destination = next) {
  const query = new URLSearchParams({ orgId: targetOrg, next: destination });
  return new NextRequest(`https://app.example.test/switch-org/open?${query}`, {
    headers: { cookie: `active_org_id=${firstOrg}` },
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.example.test");
  getUser.mockResolvedValue({ id: "client" });
  memberships.mockResolvedValue([
    { orgId: firstOrg, role: "owner" },
    { orgId: targetOrg, role: "client" },
  ]);
});

afterEach(() => vi.unstubAllEnvs());

describe("notification workspace links", () => {
  it("selects the linked client workspace before opening the resource", async () => {
    const response = await GET(request());
    expect(setActiveOrg).toHaveBeenCalledExactlyOnceWith(targetOrg);
    expect(response.headers.get("location")).toBe(
      `https://app.example.test${next}`,
    );
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("preserves the selected workspace and destination through sign-in", async () => {
    getUser.mockResolvedValue(null);
    const original = request();
    const response = await GET(original);
    const login = new URL(response.headers.get("location")!);
    expect(login.pathname).toBe("/login");
    expect(login.searchParams.get("next")).toBe(
      original.nextUrl.pathname + original.nextUrl.search,
    );
    expect(setActiveOrg).not.toHaveBeenCalled();
  });

  it("does not select a workspace after its client membership is revoked", async () => {
    memberships.mockResolvedValue([{ orgId: firstOrg, role: "client" }]);
    const response = await GET(request());
    expect(response.status).toBe(404);
    expect(setActiveOrg).not.toHaveBeenCalled();
  });

  it("declines a foreign destination", async () => {
    const response = await GET(request("//other.example/portal"));
    expect(response.status).toBe(400);
    expect(setActiveOrg).not.toHaveBeenCalled();
  });
});
