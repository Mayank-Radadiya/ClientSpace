import { PgDialect, QueryBuilder } from "drizzle-orm/pg-core";
import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";
import { GET } from "./route";

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  findContract: vi.fn(),
  from: vi.fn(),
  sign: vi.fn(),
  system: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({ getSessionContext: mocks.session }));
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
const contract = { pdfUrl: key };

function download() {
  return GET(
    new NextRequest(`https://app.example.test/api/contracts/${contractId}/pdf`),
    { params: Promise.resolve({ contractId }) },
  );
}

beforeEach(() => {
  vi.resetAllMocks();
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
      orgId,
      "signed",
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
    pdfUrl: `${orgId}/other/signed-contract.pdf`,
  });
  expect((await download()).status).toBe(404);
  expect(mocks.sign).not.toHaveBeenCalled();
});
