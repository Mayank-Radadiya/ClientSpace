import { createHash } from "node:crypto";
import { PgDialect } from "drizzle-orm/pg-core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readDocumentSnapshot } from "@/lib/contracts/signing-hash";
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
  withSystemRLS: vi.fn(),
  client: vi.fn(),
  project: vi.fn(),
  organization: vi.fn(),
  insert: vi.fn(),
  values: vi.fn(),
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
    query: {
      contracts: { findFirst: mocks.findFirst },
      clients: { findFirst: mocks.client },
      projects: { findFirst: mocks.project },
      organizations: { findFirst: mocks.organization },
    },
  }),
  withSystemRLS: mocks.withSystemRLS,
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
const incoming = new Headers();
vi.mock("next/headers", () => ({ headers: async () => incoming }));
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
  incoming.delete("x-vercel-forwarded-for");
  incoming.delete("x-forwarded-for");
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.invalid");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "fixture");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.example.test");
  mocks.findFirst.mockResolvedValue(contract);
  mocks.client.mockResolvedValue({ id: contract.id });
  mocks.project.mockResolvedValue({ id: contract.id });
  mocks.organization.mockResolvedValue({ id: "org", ...contract.organization });
  mocks.withSystemRLS.mockImplementation(async (callback) =>
    callback({
      query: { contracts: { findFirst: mocks.lookup } },
      update: () => ({ set: mocks.set }),
      insert: mocks.insert,
    }),
  );
  mocks.insert.mockReturnValue({ values: mocks.values });
  mocks.values.mockReturnValue({ returning: mocks.returning });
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
  const [organizationLookup] = mocks.organization.mock.calls[0]!;
  expect(organizationLookup.columns).toEqual({ name: true, logoUrl: true });
  expect(new PgDialect().sqlToQuery(organizationLookup.where)).toMatchObject({
    sql: '"organizations"."id" = $1',
    params: ["org"],
  });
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
  mocks.lookup.mockResolvedValueOnce({ id: contract.id, status: "viewed" });
  const result = await caller.sendToClient({ contractId: contract.id });
  expect(result).toMatchObject({
    emailDelivered: false,
    signingUrl: expect.stringContaining("/sign/"),
  });
  const token = new URL(result.signingUrl).pathname.split("/").at(-1)!;
  const { sql, params } = new PgDialect().sqlToQuery(
    mocks.lookup.mock.calls[0]![0].where,
  );
  expect(sql).toContain('"contracts"."signing_token" = $3');
  expect(params).toEqual([
    contract.id,
    "org",
    createHash("sha256").update(token).digest("hex"),
    "viewed",
    "signed",
  ]);
});

it("sends no email when another request changed the draft first", async () => {
  mocks.returning.mockResolvedValueOnce([]);
  await expect(
    caller.sendToClient({ contractId: contract.id }),
  ).rejects.toMatchObject({ code: "CONFLICT" });
  expect(mocks.sendEmail).not.toHaveBeenCalled();
});

it("resolves a document once and derives the shown HTML and PDF text from the sanitized content", async () => {
  mocks.findFirst.mockResolvedValueOnce({
    ...contract,
    bodyHtml:
      "<p>Hello {{client_name}} &amp; team.</p><script>discarded</script>",
    bodyPlainText: "old text",
    client: { ...contract.client, companyName: "Example <Co>" },
  });
  const issued = await caller.sendToClient({ contractId: contract.id });
  const rawToken = new URL(issued.signingUrl).pathname.split("/").at(-1)!;
  const { documentSnapshot, signingTokenExpiresAt } =
    mocks.set.mock.calls[0]![0];
  const frozen = readDocumentSnapshot(documentSnapshot);
  expect(frozen).toMatchObject({
    canonical: true,
    bodyHtml: "<p>Hello Example &lt;Co&gt; &amp; team.</p>",
    bodyPlainText: "Hello Example <Co> & team.",
  });

  mocks.lookup.mockResolvedValueOnce({
    ...contract,
    status: "sent",
    signingTokenExpiresAt,
    documentSnapshot,
  });
  const page = await SignContractPage({
    params: Promise.resolve({ token: rawToken }),
  });
  expect(page.props.sanitizedHtml).toBe(frozen.bodyHtml);
  expect(mocks.set.mock.calls[1]![0].documentSnapshot).toBe(documentSnapshot);
});

it("does not show a signing form when the first-view update loses a race", async () => {
  mocks.lookup.mockResolvedValue({
    ...contract,
    status: "sent",
    documentSnapshot: null,
    signingTokenExpiresAt: new Date("2099-01-01T00:00:00Z"),
  });
  mocks.returning.mockResolvedValueOnce([]);
  const page = await SignContractPage({
    params: Promise.resolve({ token: contract.id }),
  });
  expect(page.props).toMatchObject({ title: "Link changed" });
  expect(page.props).not.toHaveProperty("token");
  expect(mocks.returning).toHaveBeenCalledOnce();
});

it("sanitizes persisted HTML before returning it to the dashboard", async () => {
  mocks.findFirst.mockResolvedValue({
    ...contract,
    bodyHtml: "<p>Keep this</p><script>discarded</script>",
  });
  expect((await caller.getById({ contractId: contract.id })).bodyHtml).toBe(
    "<p>Keep this</p>",
  );
});

it("creates drafts as a service only after checking the related records in the session org", async () => {
  await expect(
    caller.create({
      title: contract.title,
      clientId: contract.id,
      projectId: contract.id,
    }),
  ).resolves.toEqual({ id: contract.id });
  const dialect = new PgDialect();
  expect(
    dialect.sqlToQuery(mocks.client.mock.calls[0]![0].where).params,
  ).toEqual([contract.id, "org"]);
  expect(
    dialect.sqlToQuery(mocks.project.mock.calls[0]![0].where).params,
  ).toEqual([contract.id, "org"]);
  expect(mocks.withSystemRLS).toHaveBeenCalledOnce();
  expect(mocks.values).toHaveBeenCalledWith(
    expect.objectContaining({ orgId: "org", status: "draft" }),
  );
});

it("denies a cross-org client before starting a privileged draft write", async () => {
  mocks.client.mockResolvedValueOnce(undefined);
  await expect(
    caller.create({ title: contract.title, clientId: contract.id }),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });
  expect(mocks.withSystemRLS).not.toHaveBeenCalled();
});

it("uses guarded service writes for update and void, including a concurrent signing loss", async () => {
  await expect(
    caller.update({ contractId: contract.id, title: "New title" }),
  ).resolves.toEqual({ ok: true });
  mocks.findFirst.mockResolvedValue({ ...contract, status: "viewed" });
  mocks.returning.mockResolvedValueOnce([]);
  await expect(
    caller.voidContract({ contractId: contract.id }),
  ).rejects.toMatchObject({ code: "CONFLICT" });
  await expect(
    caller.voidContract({ contractId: contract.id }),
  ).resolves.toEqual({ ok: true });
  const dialect = new PgDialect();
  expect(
    mocks.where.mock.calls.map(([where]) => dialect.sqlToQuery(where).params),
  ).toEqual([
    [contract.id, "org", "draft"],
    [contract.id, "org", "sent", "viewed"],
    [contract.id, "org", "sent", "viewed"],
  ]);
  expect(mocks.withSystemRLS).toHaveBeenCalledTimes(3);
});

it("denies non-admin writes before using service privileges", async () => {
  const member = contractsRouter.createCaller({
    orgId: "org",
    userId: "member",
    role: "member",
    availableOrgs: [],
  });
  await expect(
    member.create({ title: "Draft", clientId: contract.id }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(
    member.update({ contractId: contract.id, title: "Draft" }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(
    member.voidContract({ contractId: contract.id }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  expect(mocks.withSystemRLS).not.toHaveBeenCalled();
});

it.each(["timeout", "exception"])(
  "does not reveal a signing document during limiter %s",
  async (failure) => {
    if (failure === "timeout")
      mocks.limit.mockResolvedValue({ success: true, reason: "timeout" });
    else mocks.limit.mockRejectedValue(new Error("secret Redis URL"));
    const page = await SignContractPage({
      params: Promise.resolve({ token: contract.id }),
    });
    expect(page.props).toMatchObject({
      title: "Signing temporarily unavailable",
      message: "Service temporarily unavailable. Please try again shortly.",
    });
    expect(mocks.withSystemRLS).not.toHaveBeenCalled();
  },
);

it("uses the trusted IP when applying the public signing view quota", async () => {
  vi.stubEnv("VERCEL", "1");
  incoming.set("x-vercel-forwarded-for", "203.0.113.5");
  incoming.set("x-forwarded-for", "192.0.2.1");
  mocks.limit.mockResolvedValue({ success: false });
  await SignContractPage({ params: Promise.resolve({ token: contract.id }) });
  expect(mocks.limit).toHaveBeenCalledWith("view:203.0.113.5");
  expect(mocks.withSystemRLS).not.toHaveBeenCalled();
});
