import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, expect, it, vi } from "vitest";
import { getPortalInvoice } from "@/features/portal/server/invoice-data";

const mocks = vi.hoisted(() => ({
  withRLS: vi.fn(),
  findClient: vi.fn(),
  findInvoice: vi.fn(),
  findOrganization: vi.fn(),
}));

vi.mock("@/db/createDrizzleClient", () => ({ withRLS: mocks.withRLS }));

const session = { userId: "client-user", orgId: "second-org" };
const clients = [
  {
    id: "first-client",
    userId: session.userId,
    orgId: "first-org",
    status: "active",
  },
  {
    id: "second-client",
    userId: session.userId,
    orgId: session.orgId,
    status: "active",
  },
  {
    id: "revoked-client",
    userId: session.userId,
    orgId: "revoked-org",
    status: "revoked",
  },
];
const invoices = [
  { id: "first-invoice", clientId: "first-client", orgId: "first-org" },
  { id: "second-invoice", clientId: "second-client", orgId: session.orgId },
  { id: "other-invoice", clientId: "someone-else", orgId: session.orgId },
];
const organization = {
  name: "Second agency",
  stripeAccountId: "acct_second",
  stripeOnboardingComplete: true,
};
const dialect = new PgDialect();

beforeEach(() => {
  vi.resetAllMocks();
  mocks.withRLS.mockImplementation(async (_session, callback) =>
    callback({
      query: {
        clients: { findFirst: mocks.findClient },
        invoices: { findFirst: mocks.findInvoice },
        organizations: { findFirst: mocks.findOrganization },
      },
    }),
  );
  mocks.findClient.mockImplementation(async ({ where }: { where: SQL }) => {
    const { params } = dialect.sqlToQuery(where);
    return clients.find(({ userId, orgId, status }) =>
      [userId, orgId, status].every((value) => params.includes(value)),
    );
  });
  mocks.findInvoice.mockImplementation(async ({ where }: { where: SQL }) => {
    const { params } = dialect.sqlToQuery(where);
    return invoices.find(({ id, clientId, orgId }) =>
      [id, clientId, orgId].every((value) => params.includes(value)),
    );
  });
  mocks.findOrganization.mockResolvedValue(organization);
});

it("loads the invoice for the client's active organization", async () => {
  await expect(getPortalInvoice(session, "second-invoice")).resolves.toEqual({
    invoice: { ...invoices[1], organization },
  });
  expect(mocks.withRLS).toHaveBeenCalledWith(session, expect.any(Function));
  expect(
    dialect.sqlToQuery(mocks.findClient.mock.calls[0]![0].where),
  ).toMatchObject({
    sql: '("clients"."user_id" = $1 and "clients"."org_id" = $2 and "clients"."status" = $3)',
    params: [session.userId, session.orgId, "active"],
  });
  expect(
    dialect.sqlToQuery(mocks.findInvoice.mock.calls[0]![0].where),
  ).toMatchObject({
    sql: '("invoices"."id" = $1 and "invoices"."org_id" = $2 and "invoices"."client_id" = $3 and "invoices"."status" <> $4)',
    params: ["second-invoice", session.orgId, "second-client", "draft"],
  });
  const [organizationLookup] = mocks.findOrganization.mock.calls[0]!;
  expect(organizationLookup.columns).toEqual({
    name: true,
    stripeAccountId: true,
    stripeOnboardingComplete: true,
  });
  expect(dialect.sqlToQuery(organizationLookup.where)).toMatchObject({
    sql: '"organizations"."id" = $1',
    params: [session.orgId],
  });
});

it.each(["first-invoice", "other-invoice"])(
  "rejects %s outside the active client's invoice scope",
  async (invoiceId) => {
    await expect(getPortalInvoice(session, invoiceId)).resolves.toEqual({
      invoice: undefined,
    });
  },
);

it("skips the invoice query when the active organization has no active client record", async () => {
  await expect(
    getPortalInvoice({ ...session, orgId: "revoked-org" }, "second-invoice"),
  ).resolves.toBeNull();
  expect(mocks.findInvoice).not.toHaveBeenCalled();
});
