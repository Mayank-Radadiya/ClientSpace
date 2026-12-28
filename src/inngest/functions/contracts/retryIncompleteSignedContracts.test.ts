import { beforeEach, expect, it, vi } from "vitest";
import { retryIncompleteSignedContracts } from "./retryIncompleteSignedContracts";

const mocks = vi.hoisted(() => ({ find: vi.fn(), send: vi.fn() }));

vi.mock("inngest", () => ({
  Inngest: class {
    send = mocks.send;
    createFunction(_config: unknown, _trigger: unknown, handler: unknown) {
      return handler;
    }
  },
}));
vi.mock("@/db/createDrizzleClient", async () => {
  // Use Drizzle query builders to compile the nested eligibility checks.
  const { drizzle } = await import("drizzle-orm/pg-proxy");
  const tx = drizzle(async (sql, params) => ({
    rows: await mocks.find(sql, params),
  }));
  return {
    withSystemRLS: async (callback: (scope: typeof tx) => Promise<unknown>) =>
      callback(tx),
  };
});

const run = retryIncompleteSignedContracts as unknown as (context: {
  event: { id: string; ts: number };
  step: {
    run: (_name: string, work: () => Promise<unknown>) => Promise<unknown>;
  };
}) => Promise<{ retried: number }>;
const step = {
  run: async (_name: string, work: () => Promise<unknown>) => work(),
};
const event = { id: "first-scan", ts: 1 };

beforeEach(() => vi.resetAllMocks());

it("recovers signed contracts with missing PDFs or eligible unsent copies", async () => {
  mocks.find
    .mockResolvedValueOnce([
      ["email-only", "org-a"],
      ["both", "org-b"],
    ])
    .mockResolvedValueOnce([
      ["pdf-only", "org-a"],
      ["both", "org-b"],
    ]);
  await expect(run({ event, step })).resolves.toMatchObject({ retried: 3 });
  const [emailQuery] = mocks.find.mock.calls[0]!;
  const [pdfQuery] = mocks.find.mock.calls[1]!;
  expect(emailQuery).toContain(
    '"contracts"."signed_client_email_sent_at" is null',
  );
  expect(emailQuery).toContain(
    '"contracts"."signed_agency_email_sent_at" is null',
  );
  expect(emailQuery).toContain(`"contracts"."status" = 'signed'`);
  expect(pdfQuery).toContain('"contracts"."pdf_url" is null');

  expect(mocks.send).toHaveBeenCalledExactlyOnceWith(
    [
      ["email-only", "org-a"],
      ["both", "org-b"],
      ["pdf-only", "org-a"],
    ].map(([id, orgId]) => ({
      id: `contract-signed:${id}:recovery:first-scan`,
      name: "contracts/signed",
      data: { contractId: id, orgId },
    })),
  );
});

it("uses an identical recovery ID on a cron retry and a fresh ID on the next scan", async () => {
  mocks.find.mockResolvedValue([["contract", "org"]]);
  await run({ event, step });
  await run({ event, step });
  await run({ event: { ...event, id: "next-scan" }, step });
  expect(mocks.send.mock.calls[0]).toEqual(mocks.send.mock.calls[1]);
  expect(mocks.send.mock.calls[2]?.[0][0]?.id).toBe(
    "contract-signed:contract:recovery:next-scan",
  );
});

it("does not send a batch when all signed contracts are complete", async () => {
  mocks.find.mockResolvedValue([]);
  await expect(run({ event, step })).resolves.toMatchObject({ retried: 0 });
  expect(mocks.send).not.toHaveBeenCalled();
});
