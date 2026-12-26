import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import * as route from "./route";

const { getUser, memberships, clientRecord, organizations, setActiveOrg } =
  vi.hoisted(() => ({
    getUser: vi.fn(),
    memberships: vi.fn(),
    clientRecord: vi.fn(),
    organizations: vi.fn(),
    setActiveOrg: vi.fn(),
  }));

vi.mock("@/lib/auth/getUser", () => ({ getUser }));
vi.mock("@/lib/auth/getOrgMemberships", () => ({
  getOrgMemberships: memberships,
}));
vi.mock("@/lib/auth/orgSwitcher", () => ({ setActiveOrg }));
vi.mock("@/db/createDrizzleClient", () => ({
  withRLS: (_ctx: unknown, read: (tx: unknown) => unknown) =>
    read({
      query: {
        orgMemberships: { findFirst: memberships },
        clients: { findFirst: clientRecord },
      },
    }),
  withSystemRLS: (read: (tx: unknown) => unknown) =>
    read({
      query: {
        organizations: { findFirst: organizations, findMany: organizations },
      },
    }),
}));

const origin = "https://app.example.test";
const targetOrg = "10000000-0000-4000-8000-000000000002";
const next = "/portal/invoices/example?from=e;mail#to;tal";
function request(
  method = "GET",
  source: string | null = origin,
  destination = next,
) {
  const query = new URLSearchParams({ orgId: targetOrg, next: destination });
  const headers = new Headers({ host: "app.example.test" });
  if (source) headers.set("origin", source);
  return new NextRequest(`${origin}/switch-org/open?${query}`, {
    method,
    headers,
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("NEXT_PUBLIC_APP_URL", origin);
  getUser.mockResolvedValue({ id: "client" });
  memberships.mockResolvedValue({ role: "client" });
  clientRecord.mockResolvedValue({ id: "active-client" });
});
afterEach(() => vi.unstubAllEnvs());

it.each(["GET", "HEAD"] as const)(
  "keeps %s cookie-free while awaiting confirmation",
  async (method) => {
    const handler = route[method];
    const response = await handler(request(method));
    expect(response.status).toBe(200);
    expect(getUser).toHaveBeenCalledExactlyOnceWith("read-only");
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(setActiveOrg).not.toHaveBeenCalled();
    expect(await response.text()).toContain(
      method === "GET" ? 'method="post"' : "",
    );
  },
);

it("preserves the destination and workspace through sign-in", async () => {
  getUser.mockResolvedValue(null);
  const original = request();
  const response = await route.GET(original);
  const login = new URL(response.headers.get("location")!);
  expect(login.pathname).toBe("/login");
  expect(login.searchParams.get("next")).toBe(
    original.nextUrl.pathname + original.nextUrl.search,
  );
  expect(setActiveOrg).not.toHaveBeenCalled();
});

it.each([
  "https://foreign.example",
  "https://preview.app.example.test",
  "null",
  null,
])("rejects a workspace POST with origin %s", async (source) => {
  const response = await route.POST(request("POST", source));
  expect(response.status).toBe(403);
  expect(getUser).not.toHaveBeenCalled();
  expect(setActiveOrg).not.toHaveBeenCalled();
});

it("does not open the workspace when the client was revoked but still has a membership", async () => {
  clientRecord.mockResolvedValue(null);
  expect((await route.POST(request("POST"))).status).toBe(404);
  expect(setActiveOrg).not.toHaveBeenCalled();
});

it("uses the current verified portal when a notification is followed", async () => {
  organizations
    .mockResolvedValueOnce({ customDomain: "current.agency.test" })
    .mockResolvedValueOnce([{ id: targetOrg }]);
  const response = await route.POST(request("POST"));
  expect(response.headers.get("location")).toBe(
    `https://current.agency.test${next}`,
  );
  expect(setActiveOrg).not.toHaveBeenCalled();
});

it("selects the workspace on the first-party app if the portal domain was revoked", async () => {
  organizations.mockResolvedValue(null);
  const response = await route.POST(request("POST"));
  expect(response.status).toBe(303);
  expect(getUser).toHaveBeenCalledExactlyOnceWith(undefined);
  expect(response.headers.get("location")).toBe(`${origin}${next}`);
  expect(setActiveOrg).toHaveBeenCalledExactlyOnceWith(targetOrg);
});

it("declines a foreign destination", async () => {
  const response = await route.GET(
    request("GET", null, "//other.example/portal"),
  );
  expect(response.status).toBe(400);
  expect(setActiveOrg).not.toHaveBeenCalled();
});
