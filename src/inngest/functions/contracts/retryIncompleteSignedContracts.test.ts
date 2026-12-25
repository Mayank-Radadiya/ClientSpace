import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, expect, it, vi } from "vitest";
import { retryIncompleteSignedContracts } from "./retryIncompleteSignedContracts";

const mocks = vi.hoisted(() => ({ findMany: vi.fn(), send: vi.fn() }));

vi.mock("inngest", () => ({
  Inngest: class {
    send = mocks.send;
    createFunction(_config: unknown, _trigger: unknown, handler: unknown) {
      return handler;
    }
  },
}));
vi.mock("@/db/createDrizzleClient", () => ({
  withSystemRLS: async (callback: (tx: unknown) => Promise<unknown>) =>
    callback({ query: { contracts: { findMany: mocks.findMany } } }),
}));

const run = retryIncompleteSignedContracts as unknown as (context: {
  step: {
    run: (_name: string, work: () => Promise<unknown>) => Promise<unknown>;
  };
}) => Promise<{ retried: number }>;
const step = {
  run: async (_name: string, work: () => Promise<unknown>) => work(),
};

beforeEach(() => vi.resetAllMocks());

it("scans signed contracts with no PDF and recovers them using the original deterministic IDs", async () => {
  const contracts = [
    { id: "contract-a", orgId: "org-a" },
    { id: "contract-b", orgId: "org-b" },
  ];
  mocks.findMany.mockResolvedValue(contracts);
  await expect(run({ step })).resolves.toMatchObject({ retried: 2 });
  const { where, limit } = mocks.findMany.mock.calls[0]![0];
  const { sql, params } = new PgDialect().sqlToQuery(where);
  expect(sql).toContain('"contracts"."pdf_url" is null');
  expect(params).toEqual(["signed", ""]);
  expect(limit).toBe(200);
  expect(mocks.send).toHaveBeenCalledExactlyOnceWith(
    contracts.map(({ id, orgId }) => ({
      id: `contract-signed:${id}`,
      name: "contracts/signed",
      data: { contractId: id, orgId },
    })),
  );
});

it("does not send an event batch when all signed contracts have a PDF", async () => {
  mocks.findMany.mockResolvedValue([]);
  await expect(run({ step })).resolves.toMatchObject({ retried: 0 });
  expect(mocks.send).not.toHaveBeenCalled();
});
