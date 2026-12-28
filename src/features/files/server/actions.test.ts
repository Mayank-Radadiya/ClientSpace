import { PgDialect } from "drizzle-orm/pg-core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createFileVersion, getUploadToken } from "./actions";
import { getUploadKeySecret } from "./mutations";

const mocks = vi.hoisted(() => ({
  limit: vi.fn(),
  session: vi.fn(),
  project: vi.fn(),
  client: vi.fn(),
  membership: vi.fn(),
  existingVersion: vi.fn(),
  issue: vi.fn(),
  info: vi.fn(),
  insert: vi.fn(),
  execute: vi.fn(),
  revalidateTag: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidateTag: mocks.revalidateTag }));
vi.mock("@/lib/auth/session", () => ({ getSessionContext: mocks.session }));
vi.mock("@/lib/redis", () => ({
  getMutationRateLimiter: () => ({ limit: mocks.limit }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    storage: { from: () => ({}) },
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    storage: {
      from: () => ({ info: mocks.info, createSignedUploadUrl: mocks.issue }),
    },
  }),
}));
vi.mock("@/db/createDrizzleClient", () => ({
  withRLS: async (_ctx: unknown, callback: (tx: unknown) => Promise<unknown>) =>
    callback({
      query: {
        projects: { findFirst: mocks.project },
        clients: { findFirst: mocks.client },
        projectMembers: { findFirst: mocks.membership },
        organizations: { findFirst: async () => ({ plan: "starter" }) },
        fileVersions: { findFirst: mocks.existingVersion },
      },
      execute: mocks.execute,
      insert: mocks.insert,
      select: () => ({ from: () => ({ where: async () => [{ count: 0 }] }) }),
      update: () => ({
        set: () => ({ where: () => ({ returning: async () => [asset] }) }),
      }),
    }),
}));

const scope = {
  orgId: "10000000-0000-4000-8000-000000000001",
  userId: "10000000-0000-4000-8000-000000000002",
  role: "owner",
};
const upload = {
  projectId: "10000000-0000-4000-8000-000000000003",
  fileName: "contract.pdf",
  fileType: "application/pdf",
  fileSize: 1024,
};
const asset = { id: "asset-id", deletedAt: null };
const version = { id: "version-id", versionNumber: 1 };

async function requestUpload() {
  const result = await getUploadToken(upload);
  expect(result).toMatchObject({
    success: true,
    data: { storagePath: expect.any(String) },
  });
  return { ...upload, storagePath: result.data?.storagePath };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.invalid");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "fixture");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "fake-upload-test-key");
  vi.stubEnv("INTERNAL_API_SECRET", undefined);
  vi.stubEnv("UPLOAD_KEY_SECRET", undefined);
  mocks.limit.mockResolvedValue({ success: true });
  mocks.session.mockResolvedValue(scope);
  mocks.project.mockResolvedValue({ id: upload.projectId });
  mocks.issue.mockResolvedValue({
    data: { signedUrl: "https://upload.example.test" },
  });
  mocks.info.mockResolvedValue({
    data: { size: upload.fileSize, contentType: upload.fileType },
  });
  mocks.insert
    .mockReturnValueOnce({ values: () => ({ returning: async () => [asset] }) })
    .mockReturnValueOnce({
      values: () => ({ returning: async () => [version] }),
    });
});

afterEach(() => vi.unstubAllEnvs());

it("denies upload issuance to a non-member of the project's team", async () => {
  mocks.session.mockResolvedValue({ ...scope, role: "member" });
  expect(await getUploadToken(upload)).toMatchObject({
    error: "You do not have access to this project.",
  });
  expect(
    new PgDialect().sqlToQuery(mocks.project.mock.calls[0]![0].where).params,
  ).toEqual([upload.projectId, scope.orgId]);
  expect(mocks.issue).not.toHaveBeenCalled();
});

it("rejects unsupported auto-approval before issuing an upload URL", async () => {
  await expect(
    getUploadToken({ ...upload, autoApproveAfterDays: 3 }),
  ).resolves.toEqual({ error: "Automatic file approval is not supported." });
  expect(mocks.issue).not.toHaveBeenCalled();
});

it("rejects unsupported auto-approval before recording a version", async () => {
  const input = await requestUpload();
  await expect(
    createFileVersion({ ...input, autoApproveAfterDays: 3 }),
  ).resolves.toEqual({ error: "Automatic file approval is not supported." });
  expect(mocks.info).not.toHaveBeenCalled();
  expect(mocks.insert).not.toHaveBeenCalled();
});

it("denies finalization by a different user even if they may access the project", async () => {
  const input = await requestUpload();
  mocks.session.mockResolvedValue({
    ...scope,
    userId: "10000000-0000-4000-8000-000000000004",
  });
  expect(await createFileVersion(input)).toMatchObject({
    error: expect.stringContaining("Invalid upload"),
  });
  expect(mocks.info).not.toHaveBeenCalled();
  expect(mocks.insert).not.toHaveBeenCalled();
});

it.each([
  ["missing object", null],
  ["MIME mismatch", { size: upload.fileSize, contentType: "image/png" }],
  [
    "size mismatch",
    { size: upload.fileSize + 1, contentType: upload.fileType },
  ],
] as const)(
  "rejects %s at finalization before creating version records",
  async (_name, data) => {
    const input = await requestUpload();
    mocks.info.mockResolvedValueOnce({ data });
    expect(await createFileVersion(input)).toMatchObject({
      error:
        "The uploaded object does not match the requested file size or type.",
    });
    expect(mocks.info).toHaveBeenCalledExactlyOnceWith(input.storagePath);
    expect(mocks.insert).not.toHaveBeenCalled();
  },
);

it("returns the original version on repeated finalization", async () => {
  // The second request observes the committed version under the transaction lock.
  mocks.existingVersion
    .mockResolvedValueOnce(undefined)
    .mockResolvedValueOnce({ ...version, asset });
  const input = await requestUpload();
  const first = await createFileVersion(input);
  expect(first).toEqual({
    success: true,
    data: { assetId: asset.id, versionId: version.id, versionNumber: 1 },
  });
  expect(await createFileVersion(input)).toEqual(first);
  expect(mocks.execute).toHaveBeenCalledTimes(2);
  expect(mocks.info).toHaveBeenCalledOnce();
  expect(mocks.insert).toHaveBeenCalledTimes(2);
});

it.each(["timeout", "exception"])(
  "does not issue an upload or save a version during limiter %s",
  async (failure) => {
    const input = await requestUpload();
    vi.clearAllMocks();
    if (failure === "timeout")
      mocks.limit.mockResolvedValue({ success: true, reason: "timeout" });
    else mocks.limit.mockRejectedValue(new Error("secret Redis URL"));
    await expect(getUploadToken(upload)).resolves.toEqual({
      error: "Service temporarily unavailable. Please try again shortly.",
    });
    await expect(createFileVersion(input)).resolves.toEqual({
      error: "Service temporarily unavailable. Please try again shortly.",
    });
    expect(mocks.issue).not.toHaveBeenCalled();
    expect(mocks.info).not.toHaveBeenCalled();
    expect(mocks.insert).not.toHaveBeenCalled();
  },
);

it("denies uploads from a client whose lifecycle is archived", async () => {
  mocks.session.mockResolvedValue({ ...scope, role: "client" });
  mocks.project.mockResolvedValue({ id: upload.projectId, clientId: "client" });
  mocks.client.mockImplementation(async ({ where }) => {
    const query = new PgDialect().sqlToQuery(where);
    return /"clients"\."lifecycle_status" <>/.test(query.sql) &&
      query.params.includes("archived")
      ? undefined
      : { id: "client" };
  });
  await expect(getUploadToken(upload)).resolves.toMatchObject({
    error: "You do not have access to this project.",
  });
  expect(mocks.issue).not.toHaveBeenCalled();
});

it("derives the upload subkey and honors a dedicated upload secret", () => {
  vi.stubEnv("INTERNAL_API_SECRET", "root-fixture");
  vi.stubEnv("UPLOAD_KEY_SECRET", undefined);
  const derived = getUploadKeySecret();
  expect(derived).not.toBe("root-fixture");
  expect(derived).not.toBe("fake-upload-test-key");
  vi.stubEnv("UPLOAD_KEY_SECRET", "dedicated-upload-fixture");
  expect(getUploadKeySecret()).toBe("dedicated-upload-fixture");
  vi.stubEnv("UPLOAD_KEY_SECRET", undefined);
  vi.stubEnv("INTERNAL_API_SECRET", undefined);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", undefined);
  expect(() => getUploadKeySecret()).toThrow(/unavailable/i);
});
