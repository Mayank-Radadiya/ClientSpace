import { PgDialect } from "drizzle-orm/pg-core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createTRPCRouter, type TRPCContext } from "@/lib/trpc/init";
import { organizationsRouter } from "@/features/settings/server/organizationsRouter";
import { customDomainRouter } from "./router";

const mocks = vi.hoisted(() => ({
  addVercelDomain: vi.fn(),
  removeVercelDomain: vi.fn(),
  reserve: vi.fn(),
  org: vi.fn(),
  membership: vi.fn(),
  write: vi.fn(),
  fetch: vi.fn(),
  session: vi.fn(),
  emailSettings: vi.fn(),
}));

vi.mock("@/lib/trpc/init", async () => {
  const { initTRPC, TRPCError } = await import("@trpc/server");
  const t = initTRPC.context<TRPCContext>().create();
  const protectedProcedure = t.procedure.use(({ next }) => {
    const ctx = mocks.session();
    if (!ctx) throw new TRPCError({ code: "UNAUTHORIZED" });
    return next({ ctx });
  });

  return {
    createTRPCRouter: t.router,
    protectedProcedure,
    rateLimitedProcedure: protectedProcedure,
  };
});

vi.mock("@/db/createDrizzleClient", () => {
  const tx = {
    execute: vi.fn(),
    query: {
      organizations: { findFirst: mocks.org },
      orgMemberships: { findFirst: mocks.membership },
    },
    update: () => ({
      set: (values: object) => ({
        where: (where: object) => mocks.write(values, where),
      }),
    }),
  };
  return {
    withSystemRLS: (operation: (tx: unknown) => unknown) => operation(tx),
    withRLS: (_ctx: unknown, operation: (tx: unknown) => unknown) =>
      operation(tx),
  };
});

vi.mock("@/features/settings/server/updateOrganizationSettings", () => ({
  updateOrganizationSettings: mocks.emailSettings,
}));
vi.mock("@/lib/vercel/domains", () => ({
  addDomainToVercel: mocks.addVercelDomain,
  getDomainVerificationStatus: vi.fn(),
  removeDomainFromVercel: mocks.removeVercelDomain,
}));

vi.mock("@/lib/redis", () => ({
  getRedis: () => ({
    get: async () => 0,
    incr: mocks.reserve,
    eval: mocks.reserve,
  }),
  getRedisKey: (key: string) => key,
}));

const activeOrgId = "active-org";
const router = createTRPCRouter({
  organizations: organizationsRouter,
  customDomain: customDomainRouter,
});
function caller(role = "owner") {
  const context = {
    orgId: activeOrgId,
    userId: "signed-in-user",
    role,
    availableOrgs: [],
  };
  mocks.session.mockReturnValue(context);
  return router.createCaller(context);
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("RESEND_API_KEY", "re_fixture");
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "fixture");
  mocks.reserve.mockResolvedValue(1);
  vi.stubGlobal("fetch", mocks.fetch);
  mocks.membership.mockResolvedValue({ userId: "signed-in-user" });
  mocks.org.mockResolvedValueOnce({ plan: "pro", customDomain: null });
  mocks.addVercelDomain.mockResolvedValue({ success: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("connects a portal hostname for the active org through Vercel alone", async () => {
  const domain = "portal.agency.test";
  await expect(
    caller("admin").customDomain.addCustomDomain({ domain }),
  ).resolves.toMatchObject({ domain });
  expect(mocks.addVercelDomain).toHaveBeenCalledExactlyOnceWith(domain);
  expect(mocks.fetch).not.toHaveBeenCalled();
  expect(mocks.emailSettings).not.toHaveBeenCalled();
  const [values, where] = mocks.write.mock.calls[0]!;
  expect(values).toMatchObject({
    customDomain: domain,
    customDomainStatus: "pending",
  });
  expect(values).not.toHaveProperty("customEmailDomain");
  expect(new PgDialect().sqlToQuery(where).params).toEqual([activeOrgId]);
});

it("connects an email sending hostname through Resend alone", async () => {
  const domain = "email.agency.test";
  mocks.fetch.mockResolvedValue({
    ok: true,
    json: async () => ({ id: "resend-domain", status: "pending", records: [] }),
  });
  await caller().organizations.addEmailDomain({ domain });

  expect(mocks.fetch).toHaveBeenCalledOnce();
  expect(mocks.addVercelDomain).not.toHaveBeenCalled();
  expect(mocks.write).not.toHaveBeenCalled();
  expect(mocks.emailSettings).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ orgId: activeOrgId }),
    {
      customEmailDomain: domain,
      customEmailDomainId: "resend-domain",
      customEmailVerified: false,
    },
  );
});

it.each(["client", "member"])(
  "denies every portal domain procedure to a %s",
  async (role) => {
    const portal = caller(role).customDomain;
    await expect(portal.getDomainSettings()).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(portal.checkDomainStatus()).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(portal.removeCustomDomain()).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(
      portal.addCustomDomain({ domain: "portal.agency.test" }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(mocks.addVercelDomain).not.toHaveBeenCalled();
  },
);

it("rejects a caller-supplied organization before connecting a hostname", async () => {
  const input = { domain: "portal.agency.test", orgId: "other-org" };
  await expect(
    caller().customDomain.addCustomDomain(input),
  ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  expect(mocks.addVercelDomain).not.toHaveBeenCalled();
});

it("leaves Vercel untouched when the domain quota cannot be reserved", async () => {
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "test");
  mocks.reserve.mockRejectedValue(new Error("Redis unavailable"));

  await expect(
    caller().customDomain.addCustomDomain({ domain: "portal.agency.test" }),
  ).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  expect(mocks.addVercelDomain).not.toHaveBeenCalled();
  expect(mocks.write).not.toHaveBeenCalled();
});

it("reconciles a new Vercel registration after the database transaction fails", async () => {
  mocks.addVercelDomain.mockResolvedValue({ success: true, created: true });
  mocks.removeVercelDomain.mockResolvedValue({ success: true });
  mocks.write.mockRejectedValue(new Error("Database write failed"));

  await expect(
    caller().customDomain.addCustomDomain({ domain: "portal.agency.test" }),
  ).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });
  expect(mocks.removeVercelDomain).toHaveBeenCalledExactlyOnceWith(
    "portal.agency.test",
  );
});

it("preserves an existing Vercel registration the failed request did not create", async () => {
  mocks.addVercelDomain.mockResolvedValue({ success: true, created: false });
  mocks.write.mockRejectedValue(new Error("Database write failed"));

  await expect(
    caller().customDomain.addCustomDomain({ domain: "portal.agency.test" }),
  ).rejects.toThrow();
  expect(mocks.removeVercelDomain).not.toHaveBeenCalled();
});

it.each([
  [undefined, undefined],
  ["https://redis.example", undefined],
  [undefined, "fixture"],
])(
  "does not provision a hostname without complete Upstash configuration",
  async (url, token) => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", url);
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", token);
    await expect(
      caller().customDomain.addCustomDomain({ domain: "portal.agency.test" }),
    ).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(mocks.addVercelDomain).not.toHaveBeenCalled();
  },
);
