import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("inngest/next", () => ({
  serve: () => ({ GET: vi.fn(), POST: vi.fn(), PUT: vi.fn() }),
}));

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("INNGEST_SIGNING_KEY", undefined);
});
afterEach(() => vi.unstubAllEnvs());

it("rejects an unsigned hosted Inngest deployment", async () => {
  vi.stubEnv("VERCEL_ENV", "production");
  await expect(import("./route")).rejects.toThrow(/INNGEST_SIGNING_KEY/);
});

it.each([undefined, "preview"])(
  "loads during local production builds and previews (%s)",
  async (environment) => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL_ENV", environment);
    await expect(import("./route")).resolves.toHaveProperty("POST");
  },
);

it("registers handlers on hosted production when the signing key is configured", async () => {
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("INNGEST_SIGNING_KEY", "signkey-test-fixture");
  await expect(import("./route")).resolves.toHaveProperty("POST");
});
