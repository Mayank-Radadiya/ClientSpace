import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createContractSignatureHash } from "@/lib/contracts/signing-hash";
import { canonicalSigningSnapshot } from "@/lib/contracts/contract-document";
import { hashSigningToken } from "@/lib/contracts/signing-token";
import { MAX_SIGNATURE_BYTES } from "@/lib/contracts/signature-png";
import { signContractAction } from "./signContract";

const mocks = vi.hoisted(() => ({
  findFirst: vi.fn(),
  set: vi.fn(),
  where: vi.fn(),
  returning: vi.fn(),
  upload: vi.fn(),
  send: vi.fn(),
  redirect: vi.fn(),
  limit: vi.fn(),
  insertActivity: vi.fn(),
  withSystemRLS: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/rateLimit", () => ({
  contractSignRateLimit: { limit: mocks.limit },
}));
vi.mock("@/db/createDrizzleClient", () => ({
  withSystemRLS: mocks.withSystemRLS,
}));
vi.mock("inngest", () => ({
  Inngest: class {
    send = mocks.send;
  },
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    storage: { from: () => ({ upload: mocks.upload }) },
  }),
}));

const orgId = "10000000-0000-4000-8000-000000000004";
const input = {
  token: "10000000-0000-4000-8000-000000000001",
  contractId: "10000000-0000-4000-8000-000000000002",
  signerName: "Signed Client",
  signerEmail: "  CLIENT@EXAMPLE.TEST  ",
  tabMode: "type",
};
const frozen = canonicalSigningSnapshot({
  title: "Frozen title",
  bodyHtml: "<p>Frozen</p>",
});
const record = {
  orgId,
  title: "Current title",
  bodyHtml: "<p>Current</p>",
  bodyPlainText: "Current",
  documentSnapshot: frozen,
  signingTokenExpiresAt: new Date("2099-01-01T00:00:00Z"),
  status: "viewed",
  organization: { ownerId: "org-owner", name: "Agency" },
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.invalid");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "fixture");
  mocks.limit.mockResolvedValue({ success: true });
  mocks.findFirst.mockResolvedValue(record);
  mocks.returning.mockResolvedValue([{ id: input.contractId }]);
  mocks.where.mockReturnValue({ returning: mocks.returning });
  mocks.set.mockReturnValue({ where: mocks.where });
  mocks.upload.mockResolvedValue({ error: null });
  mocks.withSystemRLS.mockImplementation(async (callback) =>
    callback({
      query: { contracts: { findFirst: mocks.findFirst } },
      update: () => ({ set: mocks.set }),
      insert: () => ({ values: mocks.insertActivity }),
    }),
  );
});

it.each([
  "data:image/png;base64," + Buffer.from("not a PNG").toString("base64"),
  "data:image/png;base64," +
    Buffer.alloc(MAX_SIGNATURE_BYTES + 1).toString("base64"),
])(
  "rejects invalid or oversized drawn signature %# before storage or DB work",
  async (signatureDataUrl) => {
    await expect(
      signContractAction({ ...input, tabMode: "draw", signatureDataUrl }),
    ).rejects.toThrow(/signature/i);
    expect(mocks.withSystemRLS).not.toHaveBeenCalled();
    expect(mocks.upload).not.toHaveBeenCalled();
  },
);

it("records one timestamp with the frozen document and matches the digest, status and expiry in SQL", async () => {
  await signContractAction(input);
  expect(mocks.withSystemRLS).toHaveBeenCalledOnce();
  const saved = mocks.set.mock.calls[0]![0];
  expect(saved).toMatchObject({
    signedAt: expect.any(Date),
    signerEmail: "client@example.test",
    documentSnapshot: frozen,
    signingHashVersion: "v2",
  });
  expect(saved.updatedAt).toBe(saved.signedAt);
  expect(saved.signatureHash).toBe(
    createContractSignatureHash({
      contractId: input.contractId,
      documentSnapshot: saved.documentSnapshot,
      signerName: saved.signerName,
      signerEmail: saved.signerEmail,
      signedAt: saved.signedAt,
    }),
  );
  const condition = new PgDialect().sqlToQuery(
    mocks.where.mock.calls[0]![0] as SQL,
  );
  expect(condition.sql).toMatch(
    /"signing_token".+"status" in .+"signing_token_expires_at" > clock_timestamp\(\)/,
  );
  expect(condition.params).toEqual([
    input.contractId,
    hashSigningToken(input.token),
    "sent",
    "viewed",
    frozen,
  ]);
  expect(mocks.insertActivity).toHaveBeenCalledExactlyOnceWith({
    orgId,
    projectId: null,
    actorId: "org-owner",
    eventType: "contract_signed",
    metadata: {
      event: "contract.signed",
      contractTitle: "Frozen title",
      clientName: input.signerName,
    },
  });
  expect(mocks.send).toHaveBeenCalledExactlyOnceWith({
    id: `contract-signed:${input.contractId}`,
    name: "contracts/signed",
    data: { contractId: input.contractId, orgId },
  });
});

it("freezes the current content when a legacy issuance has no snapshot", async () => {
  mocks.findFirst.mockResolvedValue({ ...record, documentSnapshot: null });
  await signContractAction(input);
  expect(mocks.set.mock.calls[0]![0].documentSnapshot).toBe(
    canonicalSigningSnapshot({ ...record, documentSnapshot: null }),
  );
});

it("rejects signed, expired, and concurrently consumed links without dispatching", async () => {
  mocks.findFirst.mockResolvedValueOnce({ ...record, status: "signed" });
  await expect(signContractAction(input)).rejects.toThrow(
    "already been completed",
  );
  mocks.findFirst.mockResolvedValueOnce({
    ...record,
    signingTokenExpiresAt: new Date(0),
  });
  await expect(signContractAction(input)).rejects.toThrow("has expired");
  mocks.returning.mockResolvedValueOnce([]);
  await expect(signContractAction(input)).rejects.toThrow("already used");
  expect(mocks.send).not.toHaveBeenCalled();
  expect(mocks.insertActivity).not.toHaveBeenCalled();
});

it("uploads a valid drawn PNG and records only its private key", async () => {
  const base64 =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAX+XDSwAAAABJRU5ErkJggg==";
  await signContractAction({
    ...input,
    tabMode: "draw",
    signatureDataUrl: `data:image/png;base64,${base64}`,
  });
  const key = mocks.set.mock.calls[0]![0].signatureImageUrl;
  expect(key).toMatch(
    new RegExp(`^${orgId}/${input.contractId}/[a-f0-9-]{36}\\.png$`),
  );
  expect(mocks.upload).toHaveBeenCalledExactlyOnceWith(
    key,
    Buffer.from(base64, "base64"),
    {
      contentType: "image/png",
      cacheControl: "0",
      upsert: false,
    },
  );
});

it("redirects to success after a committed signature even when enqueue fails", async () => {
  mocks.send.mockRejectedValueOnce(new Error("Queue unavailable"));
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  try {
    await signContractAction(input);
    expect(mocks.returning).toHaveBeenCalledOnce();
    expect(mocks.redirect).toHaveBeenCalledWith(`/sign/${input.token}/success`);
    expect(log).toHaveBeenCalledExactlyOnceWith(
      "Failed to enqueue signed contract processing",
    );
  } finally {
    log.mockRestore();
  }
});

afterEach(() => vi.unstubAllEnvs());

it.each(["timeout", "exception"])(
  "does not sign during limiter %s",
  async (failure) => {
    if (failure === "timeout")
      mocks.limit.mockResolvedValue({ success: true, reason: "timeout" });
    else mocks.limit.mockRejectedValue(new Error("secret Redis URL"));
    await expect(signContractAction(input)).rejects.toThrow(
      "Service temporarily unavailable. Please try again shortly.",
    );
    expect(mocks.withSystemRLS).not.toHaveBeenCalled();
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(mocks.send).not.toHaveBeenCalled();
  },
);

it.each([
  [
    "transparent",
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=",
  ],
  [
    "white",
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGP4DwQACfsD/fteaysAAAAASUVORK5CYII=",
  ],
  [
    "nearly invisible",
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgBAAABgACpSjotQAAAABJRU5ErkJggg==",
  ],
])(
  "rejects a %s drawn PNG before writing the signature",
  async (_label, png) => {
    await expect(
      signContractAction({
        ...input,
        tabMode: "draw",
        signatureDataUrl: `data:image/png;base64,${png}`,
      }),
    ).rejects.toThrow(/visible ink/);
    expect(mocks.withSystemRLS).not.toHaveBeenCalled();
    expect(mocks.upload).not.toHaveBeenCalled();
  },
);
