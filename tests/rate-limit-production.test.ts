import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { limitLibraryMutation } from "@/features/contract-templates/server/rate-limit";
import { limitProjectTemplateMutation } from "@/features/project-templates/server/rate-limit";
import { enforceMessagingWriteLimit } from "@/features/messages/server/rate-limit";
import { enforceRecurringMutationLimit } from "@/features/recurring-invoices/server/mutation-limit";
import { enforceWebhookMutationLimit } from "@/features/webhooks/server/router";
import { allowShareRequest } from "@/features/share-links/server/rate-limit";
import { allowSurveyRequest } from "@/features/csat/server/rate-limit";
import { enforceDigestMutationLimit } from "@/features/status-digests/server/access";

vi.mock("@/lib/redis", () => ({
  getRedis: () => {
    throw new Error("Redis is unconfigured");
  },
  getMutationRateLimiter: () => {
    throw new Error("Redis is unconfigured");
  },
  getRedisKey: (key: string) => key,
}));
beforeEach(() => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
});
afterEach(() => vi.unstubAllEnvs());
it.each([
  [
    "status digests",
    () => enforceDigestMutationLimit("production-user", "generate"),
  ],
  ["contract templates", () => limitLibraryMutation("production-user")],
  ["project templates", () => limitProjectTemplateMutation("production-user")],
  ["messaging", () => enforceMessagingWriteLimit("production-user")],
  [
    "recurring invoices",
    () => enforceRecurringMutationLimit("production-user"),
  ],
  [
    "webhooks",
    () => enforceWebhookMutationLimit({ userId: "production-user" }),
  ],
] as const)("denies %s without production Redis", async (_name, mutate) => {
  await expect(mutate()).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
});
it("denies public share and survey requests without production Redis", async () => {
  await expect(allowShareRequest("lookup", "unknown")).resolves.toBe(false);
  await expect(allowSurveyRequest("view", "unknown")).resolves.toBe(false);
});
