import { PgDialect } from "drizzle-orm/pg-core";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET } from "./route";

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  findInvoice: vi.fn(),
  from: vi.fn(),
  sign: vi.fn(),
  system: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({ getSessionContext: mocks.session }));
vi.mock("@/db/rls", () => ({
  withRLS: async (_ctx: unknown, callback: (tx: unknown) => Promise<unknown>) =>
    callback({ query: { invoices: { findFirst: mocks.findInvoice } } }),
}));
vi.mock("@/db/createDrizzleClient", () => ({ withSystemRLS: mocks.system }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ storage: { from: mocks.from } }),
}));

const invoiceId = "10000000-0000-4000-8000-000000000001";
const orgId = "10000000-0000-4000-8000-000000000002";
const userId = "10000000-0000-4000-8000-000000000003";
const key = `${orgId}/${invoiceId}/invoice.pdf`;
const location =
  "https://storage.example.test/object/sign/invoices-pdf/fake?token=fake";
const invoice = {
  orgId,
  pdfStorageBucket: "invoices-pdf",
  pdfStorageKey: key,
  pdfUrl: null,
  pdfStatus: "ready",
};

function download(headers?: HeadersInit) {
  return GET(
    new NextRequest(`https://app.example.test/api/invoices/${invoiceId}/pdf`, {
      headers,
    }),
    { params: Promise.resolve({ invoiceId }) },
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://storage.example.test");
  vi.stubEnv("INTERNAL_API_SECRET", "test-secret");
  mocks.session.mockResolvedValue({ orgId, userId, role: "admin" });
  mocks.findInvoice.mockResolvedValue(invoice);
  mocks.sign.mockResolvedValue({ data: { signedUrl: location } });
  mocks.from.mockReturnValue({ createSignedUrl: mocks.sign });
  mocks.system.mockImplementation(async (callback) =>
    callback({ query: { invoices: { findFirst: mocks.findInvoice } } }),
  );
});

afterEach(() => vi.unstubAllEnvs());

it("denies an anonymous request or invalid internal secret before querying", async () => {
  mocks.session.mockResolvedValue(null);
  expect((await download()).status).toBe(401);
  expect((await download({ "x-internal-secret": "fake-secret" })).status).toBe(
    401,
  );
  expect(mocks.findInvoice).not.toHaveBeenCalled();
  expect(mocks.sign).not.toHaveBeenCalled();
});

it("scopes the lookup to the caller's organization", async () => {
  mocks.session.mockResolvedValue({
    orgId: "wrong-org",
    userId,
    role: "admin",
  });
  mocks.findInvoice.mockImplementation(async ({ where }) =>
    new PgDialect().sqlToQuery(where).params.includes(orgId)
      ? invoice
      : undefined,
  );
  expect((await download()).status).toBe(404);
  expect(mocks.sign).not.toHaveBeenCalled();
});

it("allows the matching active client only", async () => {
  mocks.session.mockResolvedValue({ orgId, userId, role: "client" });
  mocks.findInvoice.mockResolvedValueOnce({
    ...invoice,
    client: { orgId, userId: "another-client", status: "active" },
  });
  expect((await download()).status).toBe(403);
  mocks.findInvoice.mockResolvedValueOnce({
    ...invoice,
    client: { orgId, userId, status: "revoked" },
  });
  expect((await download()).status).toBe(403);
  mocks.findInvoice.mockResolvedValueOnce({
    ...invoice,
    client: { orgId, userId, status: "active" },
  });
  expect((await download()).status).toBe(302);
});

it("redirects an authorized caller to a five-minute URL without caching it", async () => {
  const result = await download();
  expect(result.status).toBe(302);
  expect(result.headers.get("location")).toBe(location);
  expect(result.headers.get("cache-control")).toBe("private, no-store");
  expect(mocks.from).toHaveBeenCalledExactlyOnceWith("invoices-pdf");
  expect(mocks.sign).toHaveBeenCalledExactlyOnceWith(key, 300, {
    download: true,
  });
});

it("uses only system context for a valid internal credential", async () => {
  expect((await download({ "x-internal-secret": "test-secret" })).status).toBe(
    302,
  );
  expect(mocks.session).not.toHaveBeenCalled();
  expect(mocks.system).toHaveBeenCalledOnce();
});

it("supports a scoped legacy invoice URL and rejects a cross-bucket reference", async () => {
  mocks.findInvoice.mockResolvedValue({
    ...invoice,
    pdfStorageBucket: null,
    pdfStorageKey: null,
    pdfUrl: `https://storage.example.test/storage/v1/object/public/invoices-pdf/${key}`,
  });
  expect((await download()).status).toBe(302);
  mocks.findInvoice.mockResolvedValue({
    ...invoice,
    pdfStorageBucket: "project-files",
  });
  expect((await download()).status).toBe(404);
  expect(mocks.from).toHaveBeenCalledExactlyOnceWith("invoices-pdf");
});

it.each([
  ["pending", 202],
  ["generating", 202],
  ["failed", 503],
])("keeps the %s generation response", async (pdfStatus, status) => {
  mocks.findInvoice.mockResolvedValue({ ...invoice, pdfStatus });
  expect((await download()).status).toBe(status);
  expect(mocks.sign).not.toHaveBeenCalled();
});
