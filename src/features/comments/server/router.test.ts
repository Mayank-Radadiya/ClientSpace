import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { commentsRouter } from "./router";

const { limit, withRLS } = vi.hoisted(() => ({
  limit: vi.fn(),
  withRLS: vi.fn(),
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ authorization: "Bearer fixture" }),
}));
vi.mock("@/lib/auth/getCachedUser", () => ({
  getCachedUser: async () => ({ id: "user" }),
}));
vi.mock("@/lib/auth/orgSwitcher", () => ({
  getActiveOrgId: async () => "org",
}));
vi.mock("@/lib/auth/getOrgMemberships", () => ({
  getOrgMemberships: async () => [
    { orgId: "org", role: "owner", organization: { name: "Org", slug: "org" } },
  ],
}));
vi.mock("@/lib/redis", () => ({ mutationRateLimiter: { limit } }));
vi.mock("@/db/createDrizzleClient", () => ({ withRLS }));
vi.mock("@/features/portal/server/annotations", () => ({}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.invalid");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "fixture");
});
afterEach(() => vi.unstubAllEnvs());

const id = "10000000-0000-4000-8000-000000000001";

const caller = commentsRouter.createCaller({
  orgId: "org",
  userId: "user",
  role: "owner",
  availableOrgs: [],
});

it.each([
  [
    "createAnnotation",
    () =>
      caller.createAnnotation({ assetId: id, body: "Feedback", x: 0, y: 0 }),
  ],
  ["createReply", () => caller.createReply({ parentId: id, body: "Reply" })],
] as const)("enforces the user mutation quota on %s", async (_name, submit) => {
  limit.mockResolvedValue({ success: false });
  await expect(submit()).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
  expect(withRLS).not.toHaveBeenCalled();
});
