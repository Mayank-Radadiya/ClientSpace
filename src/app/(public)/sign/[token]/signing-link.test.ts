import { createHash } from "node:crypto";
import { PgDialect } from "drizzle-orm/pg-core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import SignContractPage from "./page";
import { contractsRouter } from "@/features/contracts/server/router";

const mocks = vi.hoisted(() => ({
  findFirst: vi.fn(),
  set: vi.fn(),
  where: vi.fn(),
  returning: vi.fn(),
  sendEmail: vi.fn(),
  lookup: vi.fn(),
  limit: vi.fn(),
}));

vi.mock("@/lib/trpc/init", async () => {
  const { initTRPC } = await import("@trpc/server");
  const t = initTRPC
    .context<{ orgId: string; userId: string; role: string }>()
    .create();
  return {
    createTRPCRouter: t.router,
    protectedProcedure: t.procedure,
    rateLimitedProcedure: t.procedure,
  };
});
vi.mock("@/db/createDrizzleClient", () => ({
  createDrizzleClient: async () => ({
    query: { contracts: { findFirst: mocks.findFirst } },
    update: () => ({ set: mocks.set }),
  }),
  withSystemRLS: async (callback: (tx: unknown) => Promise<unknown>) =>
    callback({
      query: { contracts: { findFirst: mocks.lookup } },
      update: () => ({ set: mocks.set }),
    }),
}));
vi.mock("@/lib/resend/server", () => ({
  getResend: () => ({ emails: { send: mocks.sendEmail } }),
}));
vi.mock("@/emails/ContractSigningRequest", () => ({
  ContractSigningRequest: (props: { signingUrl: string }) => props,
}));
vi.mock("@/app/(public)/sign/[token]/_components/SigningPageClient", () => ({
  SigningPageClient: () => null,
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/rateLimit", () => ({
  contractSignRateLimit: { limit: mocks.limit },
}));

const contract = {
  id: "10000000-0000-4000-8000-000000000002",
  title: "Example contract",
  status: "draft",
  bodyHtml: "<p>Agreed document</p>",
  bodyPlainText: "Agreed document",
  client: {
    email: "example@example.test",
    contactName: "Example",
    orgId: "org",
    status: "active",
  },
  organization: { name: "Example agency", logoUrl: null },
};
const caller = contractsRouter.createCaller({
  orgId: "org",
  userId: "agency-user",
  role: "owner",
  availableOrgs: [],
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.example.test");
  mocks.findFirst.mockResolvedValue(contract);
  mocks.returning.mockResolvedValue([{ id: contract.id }]);
  mocks.set.mockReturnValue({ where: mocks.where });
  mocks.where.mockReturnValue({ returning: mocks.returning });
  mocks.sendEmail.mockResolvedValue({
    data: { id: "fake-email-id" },
    error: null,
  });
  mocks.limit.mockResolvedValue({ success: true });
});

afterEach(() => vi.unstubAllEnvs());

it("emails the same raw token the public page resolves to the stored SHA-256 digest", async () => {
  const issued = await caller.sendToClient({ contractId: contract.id });
  const rawToken = new URL(issued.signingUrl).pathname.split("/").at(-1)!;
  const written = mocks.set.mock.calls[0]![0];
  const digest = createHash("sha256").update(rawToken).digest("hex");
  expect(written.signingToken).toBe(digest);
  expect(JSON.stringify(mocks.set.mock.calls)).not.toContain(rawToken);
  expect(mocks.sendEmail).toHaveBeenCalledWith(
    expect.objectContaining({
      to: contract.client.email,
      react: expect.objectContaining({ signingUrl: issued.signingUrl }),
    }),
  );

  mocks.lookup.mockImplementation(async ({ where }) => {
    const { params } = new PgDialect().sqlToQuery(where);
    return params[0] === digest
      ? {
          ...contract,
          status: "viewed",
          signingTokenExpiresAt: written.signingTokenExpiresAt,
          documentSnapshot: written.documentSnapshot,
        }
      : null;
  });
  const page = await SignContractPage({
    params: Promise.resolve({ token: rawToken }),
  });
  expect(page.props).toMatchObject({
    token: rawToken,
    contractId: contract.id,
    title: contract.title,
  });
  expect(mocks.lookup).toHaveBeenCalledOnce();
});

it.each(["return", "throw"])(
  "restores the matching unviewed draft on a provider %s",
  async (mode) => {
    if (mode === "return")
      mocks.sendEmail.mockResolvedValue({ error: { message: "Rejected" } });
    else mocks.sendEmail.mockRejectedValue(new Error("Timeout"));
    await expect(
      caller.sendToClient({ contractId: contract.id }),
    ).rejects.toMatchObject({ code: "BAD_GATEWAY" });
    const [issued, restored] = mocks.set.mock.calls;
    expect(restored?.[0]).toMatchObject({
      status: "draft",
      signingToken: null,
      signingTokenExpiresAt: null,
      documentSnapshot: null,
    });
    const { sql, params } = new PgDialect().sqlToQuery(
      mocks.where.mock.calls[1]![0],
    );
    expect(sql).toMatch(/"signing_token" = .+"status" = .+"viewed_at" is null/);
    expect(params).toContain(issued?.[0].signingToken);
  },
);

it("preserves an already-viewed issuance and returns its link when delivery is uncertain", async () => {
  mocks.sendEmail.mockRejectedValue(new Error("Timeout"));
  mocks.returning
    .mockResolvedValueOnce([{ id: contract.id }])
    .mockResolvedValueOnce([]);
  await expect(
    caller.sendToClient({ contractId: contract.id }),
  ).resolves.toMatchObject({
    emailDelivered: false,
    signingUrl: expect.stringContaining("/sign/"),
  });
});

it("sends no email when another request changed the draft first", async () => {
  mocks.returning.mockResolvedValueOnce([]);
  await expect(
    caller.sendToClient({ contractId: contract.id }),
  ).rejects.toMatchObject({ code: "CONFLICT" });
  expect(mocks.sendEmail).not.toHaveBeenCalled();
});
