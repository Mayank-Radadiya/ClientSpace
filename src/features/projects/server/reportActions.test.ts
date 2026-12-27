import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { sendReportToClient } from "./reportActions";

const mocks = vi.hoisted(() => ({
  limit: vi.fn(),
  send: vi.fn(),
  render: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({
  getSessionContext: async () => ({
    userId: "actor",
    orgId: "org",
    role: "owner",
  }),
}));
vi.mock("@/lib/redis", () => ({
  getMutationRateLimiter: () => ({ limit: mocks.limit }),
}));
vi.mock("@/lib/resend/server", () => ({
  getResend: () => ({ emails: { send: mocks.send } }),
}));
vi.mock("./cache", () => ({
  getProjectReportRecipient: async () => ({
    name: "Project",
    email: "client@example.test",
    clientId: "client",
    status: "active",
    priority: "medium",
  }),
}));
vi.mock("@react-pdf/renderer", () => ({
  Document: "div",
  Page: "div",
  Text: "div",
  View: "div",
  StyleSheet: { create: (value: unknown) => value },
  renderToBuffer: mocks.render,
}));
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.invalid");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "fixture");
  mocks.render.mockResolvedValue(Buffer.from("PDF"));
  mocks.send.mockResolvedValue({ error: null });
});
afterEach(() => vi.unstubAllEnvs());
it.each(["timeout", "exception"])(
  "does not render or email a report during limiter %s",
  async (failure) => {
    if (failure === "timeout")
      mocks.limit.mockResolvedValue({ success: true, reason: "timeout" });
    else mocks.limit.mockRejectedValue(new Error("secret Redis URL"));
    await expect(
      sendReportToClient({
        projectId: "10000000-0000-4000-8000-000000000001",
        sections: ["overview"],
      }),
    ).resolves.toEqual({
      success: false,
      error: "Service temporarily unavailable. Please try again shortly.",
    });
    expect(mocks.render).not.toHaveBeenCalled();
    expect(mocks.send).not.toHaveBeenCalled();
  },
);
