import { vi } from "vitest";
import { a, roleMatrix } from "./fixtures";

const state = vi.hoisted(() => ({
  userId: null as string | null,
  orgId: "",
  cache: new Map<string, unknown>(),
  redis: new Map<string, unknown>(),
  signUpload: vi.fn(),
  signDownload: vi.fn(),
  objectInfo: vi.fn(),
  remove: vi.fn(),
  revokeCache: vi.fn(),
  registerJob: vi.fn(),
  upload: vi.fn(),
  fetch: vi.fn(),
  send: vi.fn(),
  memberships: vi.fn(),
  useDatabaseMemberships: false,
}));

vi.mock("@/db/pool", async () => {
  const { isolationPool } = await import("./database");
  return { pool: isolationPool };
});
vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers({ authorization: "Bearer isolation-fixture" }),
}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: state.revokeCache,
  unstable_cache:
    <T>(read: () => Promise<T>, keys: string[]) =>
    async () => {
      const key = JSON.stringify(keys);
      if (!state.cache.has(key)) state.cache.set(key, await read());
      return state.cache.get(key) as T;
    },
}));
vi.mock("@/lib/auth/getCachedUser", () => ({
  getCachedUser: async () => state.userId && { id: state.userId },
}));
vi.mock("@/lib/auth/getOrgMemberships", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("@/lib/auth/getOrgMemberships")>();
  return {
    getOrgMemberships: (userId: string) =>
      state.useDatabaseMemberships
        ? original.getOrgMemberships(userId)
        : state.memberships(userId),
  };
});
vi.mock("@/lib/auth/orgSwitcher", () => ({
  getActiveOrgId: async () => state.orgId,
  setActiveOrg: async (orgId: string) => {
    state.orgId = orgId;
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => ({
        data: { user: state.userId && { id: state.userId } },
      }),
    },
    storage: {
      from: () => ({
        createSignedUrl: state.signDownload,
        upload: state.upload,
        getPublicUrl: (path: string) => ({
          data: { publicUrl: `https://storage.example.invalid/${path}` },
        }),
      }),
    },
    channel: () => ({ subscribe: vi.fn(), send: state.send }),
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    storage: {
      from: () => ({
        createSignedUploadUrl: state.signUpload,
        upload: state.upload,
        createSignedUrl: state.signDownload,
        info: state.objectInfo,
        remove: state.remove,
      }),
    },
  }),
}));
vi.mock("@/lib/redis", () => {
  const limiter = { limit: async () => ({ success: true }) };
  return {
    redis: {
      get: async (key: string) => state.redis.get(key),
      set: async (key: string, value: unknown) => state.redis.set(key, value),
    },
    getRedis: () => ({ eval: async () => 1 }),
    getRedisKey: (key: string) => key,
    mutationRateLimiter: limiter,
    getMutationRateLimiter: () => limiter,
    getInvitationRateLimiter: () => limiter,
  };
});
vi.mock("@/inngest/client", () => ({
  inngest: { send: state.send, createFunction: state.registerJob },
  enqueueSignedContract: state.send,
}));
vi.mock("@/lib/stripe/server", () => ({ stripe: {} }));
vi.mock("@/lib/resend/server", () => ({
  getResend: () => ({ emails: { send: state.send } }),
}));

export function become(userId: string | null, orgId = a.id) {
  state.userId = userId;
  state.orgId = orgId;
}

export function resetRuntime() {
  vi.clearAllMocks();
  state.cache.clear();
  state.redis.clear();
  state.memberships.mockImplementation((userId: string) =>
    roleMatrix
      .filter((role) => role.userId === userId)
      .map(({ org, role }) => ({
        orgId: org.id,
        role,
        organization: { name: org.name, slug: org.name },
      })),
  );
  state.signUpload.mockResolvedValue({ data: { token: "upload-fixture" } });
  state.signDownload.mockResolvedValue({
    data: { signedUrl: "https://storage.example.invalid/signed" },
  });
  state.objectInfo.mockResolvedValue({
    data: { size: 500, contentType: "application/pdf" },
  });
  state.remove.mockResolvedValue({ error: null });
  state.upload.mockResolvedValue({ error: null });
  state.send.mockResolvedValue({ error: null });
  state.fetch.mockImplementation(async (input: RequestInfo | URL) => {
    if (
      typeof input === "string" &&
      input.startsWith("https://api.resend.com/domains")
    ) {
      return Response.json({
        id: "domain-fixture",
        status: "verified",
        records: [],
      });
    }
    throw new Error("Unexpected external fetch in the isolation suite.");
  });
  vi.stubGlobal("fetch", state.fetch);
  vi.stubEnv("RESEND_API_KEY", "re_isolation");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "synthetic-isolation-signing-key");
  become(null);
}

export { state as integrations };
