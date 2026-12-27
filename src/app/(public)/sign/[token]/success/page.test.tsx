import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import Page from "./page";

const mocks = vi.hoisted(() => ({ limit: vi.fn(), status: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/rateLimit", () => ({
  contractSignRateLimit: { limit: mocks.limit },
}));
vi.mock("./signing-status", () => ({ getSigningStatus: mocks.status }));
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.invalid");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "fixture");
  mocks.status.mockResolvedValue("signed");
});
afterEach(() => vi.unstubAllEnvs());
it.each(["timeout", "exception"])(
  "does not disclose signing status during limiter %s",
  async (failure) => {
    if (failure === "timeout")
      mocks.limit.mockResolvedValue({ success: true, reason: "timeout" });
    else mocks.limit.mockRejectedValue(new Error("secret Redis URL"));
    const html = renderToStaticMarkup(
      await Page({
        params: Promise.resolve({
          token: "10000000-0000-4000-8000-000000000001",
        }),
      }),
    );
    expect(html).toContain("Signing status unavailable");
    expect(html).not.toContain("Document signed");
    expect(html).not.toContain("secret");
    expect(mocks.status).not.toHaveBeenCalled();
  },
);
