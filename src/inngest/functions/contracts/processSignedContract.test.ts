import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { processSignedContract } from "./processSignedContract";

const mocks = vi.hoisted(() => ({
  contract: vi.fn(),
  owner: vi.fn(),
  send: vi.fn(),
  download: vi.fn(),
  render: vi.fn(),
  upload: vi.fn(),
  save: vi.fn(),
}));

vi.mock("inngest", () => ({
  Inngest: class {
    createFunction(_config: unknown, _trigger: unknown, handler: unknown) {
      return handler;
    }
  },
  NonRetriableError: Error,
}));
vi.mock("@/db/createDrizzleClient", () => ({
  withSystemRLS: async (callback: (tx: unknown) => Promise<unknown>) =>
    callback({
      query: {
        contracts: { findFirst: mocks.contract },
      },
      select: () => ({
        from: () => ({
          innerJoin: () => ({
            innerJoin: () => ({ where: () => ({ limit: mocks.owner }) }),
          }),
        }),
      }),
      update: () => ({ set: mocks.save }),
    }),
}));
vi.mock("@/lib/resend/server", () => ({
  getResend: () => ({ emails: { send: mocks.send } }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    storage: {
      from: () => ({ download: mocks.download, upload: mocks.upload }),
    },
  }),
}));
vi.mock("@react-pdf/renderer", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@react-pdf/renderer")>()),
  renderToBuffer: mocks.render,
}));

const contractId = "10000000-0000-4000-8000-000000000001";
const orgId = "10000000-0000-4000-8000-000000000002";
const key = `${orgId}/${contractId}/existing-copy.pdf`;
const pdf = Buffer.from("test-pdf-data");
const run = processSignedContract as unknown as (context: {
  event: { data: { contractId: string; orgId: string } };
  step: {
    run: (_name: string, work: () => Promise<unknown>) => Promise<unknown>;
  };
}) => Promise<unknown>;

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.example.test");
  mocks.contract.mockResolvedValue({
    id: contractId,
    pdfUrl: key,
    title: "Fee amendment",
    bodyHtml: "<p>Terms</p>",
    bodyPlainText: "Terms",
    signedAt: new Date("2026-01-01T00:00:00.000Z"),
    organization: { name: "Agency", logoUrl: null },
    client: { email: "client@example.test", orgId, status: "active" },
  });
  mocks.owner.mockResolvedValue([{ email: "owner@example.test" }]);
  mocks.download.mockResolvedValue({ data: new Blob([pdf]) });
  mocks.send.mockResolvedValue({ error: null });
  mocks.save.mockReturnValue({ where: async () => undefined });
});

afterEach(() => vi.unstubAllEnvs());

it("skips PDF generation but retries both notification steps with stable, separate idempotency keys", async () => {
  const step = {
    run: async (_name: string, work: () => Promise<unknown>) => work(),
  };
  const event = { data: { contractId, orgId } };
  await run({ event, step });
  await run({ event, step });

  expect(mocks.render).not.toHaveBeenCalled();
  expect(mocks.upload).not.toHaveBeenCalled();
  expect(mocks.save).not.toHaveBeenCalledWith(
    expect.objectContaining({ pdfUrl: expect.anything() }),
  );
  expect(mocks.download).toHaveBeenCalledTimes(2);
  expect(mocks.download).toHaveBeenCalledWith(key);

  const clientKey = { idempotencyKey: `contract-signed-${contractId}-client` };
  const agencyKey = { idempotencyKey: `contract-signed-${contractId}-agency` };
  expect(
    mocks.send.mock.calls.filter(
      ([email]) => email.to === "client@example.test",
    ),
  ).toEqual(
    Array(2).fill([
      expect.objectContaining({
        attachments: [{ filename: "signed-contract.pdf", content: pdf }],
      }),
      clientKey,
    ]),
  );
  expect(
    mocks.send.mock.calls.filter(
      ([email]) => email.to === "owner@example.test",
    ),
  ).toEqual(Array(2).fill([expect.anything(), agencyKey]));
});

it("renders a struck fee from existing signed HTML even if its old text flattened the amendment", async () => {
  mocks.contract.mockResolvedValueOnce({
    ...(await mocks.contract()),
    pdfUrl: null,
    documentSnapshot: JSON.stringify({
      title: "Fee amendment",
      bodyHtml: "<p>Fee: <s>$100</s> $150</p>",
      bodyPlainText: "Fee: $100 $150",
      canonical: true,
    }),
  });
  mocks.render.mockResolvedValue(pdf);
  mocks.upload.mockResolvedValue({ error: null });
  mocks.save.mockReturnValue({ where: async () => undefined });
  await run({
    event: { data: { contractId, orgId } },
    step: { run: async (_name, work) => work() },
  });

  const doc = mocks.render.mock.calls[0]![0];
  const page = doc.props.children;
  const body = page.props.children[2];
  expect(body.props.children[1].props).toMatchObject({
    children: "$100",
    style: { textDecoration: "line-through" },
  });
  expect(mocks.upload).toHaveBeenCalledOnce();
  expect(mocks.save).toHaveBeenCalledWith(
    expect.objectContaining({
      pdfUrl: `${orgId}/${contractId}/signed-contract.pdf`,
    }),
  );
});

it("does not send an agency email when the current owner is unavailable", async () => {
  mocks.owner.mockResolvedValue([]);
  await run({
    event: { data: { contractId, orgId } },
    step: { run: async (_name, work) => work() },
  });
  expect(mocks.send).toHaveBeenCalledTimes(1);
  expect(mocks.send.mock.calls[0]?.[0].to).toBe("client@example.test");
});

it.each(["client", "agency"])(
  "recovers only the %s copy after the other recipient succeeds",
  async (missing) => {
    const contract = await mocks.contract();
    mocks.contract.mockImplementation(async () => ({ ...contract }));
    mocks.save.mockImplementation((values: object) => ({
      where: async () => Object.assign(contract, values),
    }));
    const missingKey = `contract-signed-${contractId}-${missing}`;
    let fail = true;
    mocks.send.mockImplementation(async (_email, { idempotencyKey }) => ({
      error:
        fail && idempotencyKey === missingKey
          ? { message: "provider unavailable" }
          : null,
    }));
    const options: Parameters<typeof run>[0] = {
      event: { data: { contractId, orgId } },
      step: { run: async (_name, work) => work() },
    };
    await expect(run(options)).rejects.toThrow(/failed to email/i);
    fail = false;
    mocks.send.mockClear();
    await run(options);
    expect(mocks.send).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
      idempotencyKey: missingKey,
    });
    expect(contract.signedClientEmailSentAt).toBeInstanceOf(Date);
    expect(contract.signedAgencyEmailSentAt).toBeInstanceOf(Date);
    expect(mocks.render).not.toHaveBeenCalled();
  },
);
