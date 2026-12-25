import { PgDialect, QueryBuilder } from "drizzle-orm/pg-core";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET } from "./route";

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  getUser: vi.fn(),
  cookieOrg: vi.fn(),
  memberships: vi.fn(),
  findContract: vi.fn(),
  from: vi.fn(),
  sign: vi.fn(),
  system: vi.fn(),
  send: vi.fn(),
}));
vi.mock("inngest", () => ({
  Inngest: class {
    send = mocks.send;
  },
}));
vi.mock("@/lib/auth/session", () => ({ getSessionContext: mocks.session }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: mocks.getUser } }),
}));
vi.mock("@/lib/auth/orgSwitcher", () => ({ getActiveOrgId: mocks.cookieOrg }));
vi.mock("@/lib/auth/getOrgMemberships", () => ({
  getOrgMemberships: mocks.memberships,
}));
vi.mock("@/db/rls", () => ({
  withRLS: async (_ctx: unknown, callback: (tx: unknown) => Promise<unknown>) =>
    callback({ query: { contracts: { findFirst: mocks.findContract } } }),
}));
vi.mock("@/db/createDrizzleClient", () => ({ withSystemRLS: mocks.system }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ storage: { from: mocks.from } }),
}));

const contractId = "10000000-0000-4000-8000-000000000001";
const orgId = "10000000-0000-4000-8000-000000000002";
const userId = "10000000-0000-4000-8000-000000000003";
const key = `${orgId}/${contractId}/signed-contract.pdf`;
const location =
  "https://storage.example.test/object/sign/contracts-pdf/fake?token=fake";
const contract = { orgId, pdfUrl: key };

function download(headers?: HeadersInit) {
  return GET(
    new NextRequest(
      `https://app.example.test/api/contracts/${contractId}/pdf`,
      { headers },
    ),
    { params: Promise.resolve({ contractId }) },
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("INTERNAL_API_SECRET", "test-secret");
  mocks.session.mockResolvedValue({ orgId, userId, role: "owner" });
  mocks.findContract.mockResolvedValue(contract);
  mocks.sign.mockResolvedValue({ data: { signedUrl: location } });
  mocks.from.mockReturnValue({ createSignedUrl: mocks.sign });
  const builder = new QueryBuilder();
  mocks.system.mockImplementation(async (callback) =>
    callback({
      query: { contracts: { findFirst: mocks.findContract } },
      select: builder.select.bind(builder),
    }),
  );
});

afterEach(() => vi.unstubAllEnvs());

it("denies a signed-out user and an unauthorized agency role", async () => {
  mocks.session.mockResolvedValueOnce(null);
  expect((await download()).status).toBe(401);
  mocks.session.mockResolvedValueOnce({ orgId, userId, role: "member" });
  expect((await download()).status).toBe(403);
  expect(mocks.findContract).not.toHaveBeenCalled();
});

it("looks up signed contracts in the caller's organization", async () => {
  mocks.session.mockResolvedValue({
    orgId: "wrong-org",
    userId,
    role: "owner",
  });
  mocks.findContract.mockImplementation(async ({ where }) =>
    new PgDialect().sqlToQuery(where).params.includes(orgId)
      ? contract
      : undefined,
  );
  expect((await download()).status).toBe(404);
  expect(mocks.sign).not.toHaveBeenCalled();
});

it("scopes client access to the linked active client in the same org", async () => {
  mocks.findContract.mockImplementation(async ({ where }) => {
    const { sql, params } = new PgDialect().sqlToQuery(where);
    expect(sql).toContain('"clients"."id" = "contracts"."client_id"');
    expect(params).toEqual([
      contractId,
      "signed",
      orgId,
      orgId,
      expect.any(String),
      "active",
    ]);
    return params.includes(userId) ? contract : undefined;
  });
  mocks.session.mockResolvedValueOnce({
    orgId,
    userId: "wrong-client",
    role: "client",
  });
  expect((await download()).status).toBe(404);
  expect(mocks.sign).not.toHaveBeenCalled();
  mocks.session.mockResolvedValueOnce({ orgId, userId, role: "client" });
  expect((await download()).status).toBe(302);
});

it("redirects to a signed URL scoped to the contract with a no-store response", async () => {
  const result = await download();
  expect(result.status).toBe(302);
  expect(result.headers.get("location")).toBe(location);
  expect(result.headers.get("cache-control")).toBe("private, no-store");
  expect(mocks.from).toHaveBeenCalledExactlyOnceWith("contracts-pdf");
  expect(mocks.sign).toHaveBeenCalledExactlyOnceWith(key, 300, {
    download: "signed-contract.pdf",
  });
});

it("rejects an object reference linked to another contract", async () => {
  mocks.findContract.mockResolvedValue({
    orgId,
    pdfUrl: `${orgId}/other/signed-contract.pdf`,
  });
  expect((await download()).status).toBe(404);
  expect(mocks.sign).not.toHaveBeenCalled();
});

it("scopes a valid internal credential to the exact signed contract", async () => {
  const result = await download({ "x-internal-secret": "test-secret" });
  expect(result.status).toBe(302);
  expect(mocks.session).not.toHaveBeenCalled();
  expect(mocks.system).toHaveBeenCalledOnce();
  expect(
    new PgDialect().sqlToQuery(mocks.findContract.mock.calls[0]![0].where)
      .params,
  ).toEqual([contractId, "signed"]);
});

it.each(["wrong-token", "short"])(
  "rejects an invalid internal credential %s without a session",
  async (secret) => {
    mocks.session.mockResolvedValueOnce(null);
    expect((await download({ "x-internal-secret": secret })).status).toBe(401);
    expect(mocks.system).not.toHaveBeenCalled();
    expect(mocks.send).not.toHaveBeenCalled();
  },
);

it("returns 202 and uses the original event ID to recover an authorized signed contract without its PDF", async () => {
  mocks.findContract.mockResolvedValue({ orgId, pdfUrl: null });
  const result = await download();
  expect(result.status).toBe(202);
  expect(result.headers.get("retry-after")).toBe("5");
  expect(result.headers.get("cache-control")).toBe("private, no-store");
  expect(mocks.send).toHaveBeenCalledExactlyOnceWith({
    id: `contract-signed:${contractId}`,
    name: "contracts/signed",
    data: { contractId, orgId },
  });
  expect(mocks.sign).not.toHaveBeenCalled();
});

it("uses the verified host membership when the active org cookie selects another org", async () => {
  const { getSessionContext } =
    await vi.importActual<typeof import("@/lib/auth/session")>(
      "@/lib/auth/session",
    );
  const activeOrgId = "10000000-0000-4000-8000-000000000008";
  const otherMembership = {
    orgId: activeOrgId,
    role: "member",
    organization: { name: "Other agency", slug: "other-agency" },
  };
  const hostMembership = {
    orgId,
    role: "owner",
    organization: { name: "Host agency", slug: "host-agency" },
  };
  mocks.cookieOrg.mockResolvedValue(activeOrgId);
  mocks.getUser.mockResolvedValue({ data: { user: { id: userId } } });
  mocks.memberships.mockResolvedValue([otherMembership, hostMembership]);
  mocks.session.mockImplementation(getSessionContext);
  mocks.findContract.mockImplementation(async ({ where }) =>
    new PgDialect().sqlToQuery(where).params.includes(orgId)
      ? contract
      : undefined,
  );
  const headers = {
    "x-org-id": orgId,
    "x-org-slug": "host-agency",
    "x-custom-domain": "portal.example.test",
  };

  expect((await download(headers)).status).toBe(302);
  expect(mocks.cookieOrg).not.toHaveBeenCalled();

  mocks.memberships.mockResolvedValue([otherMembership]);
  expect((await download(headers)).status).toBe(401);
  expect(mocks.findContract).toHaveBeenCalledOnce();
  expect(mocks.sign).toHaveBeenCalledOnce();
});
