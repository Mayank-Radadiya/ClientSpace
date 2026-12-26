import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  post: vi.fn(),
  organization: vi.fn(),
  preferences: vi.fn(),
}));
vi.mock("@/db/createDrizzleClient", () => ({
  withSystemRLS: (run: (tx: object) => unknown) =>
    run({
      query: {
        organizations: { findFirst: mocks.organization },
        notificationPreferences: { findFirst: mocks.preferences },
      },
    }),
}));
vi.mock("@/lib/security/slack-webhook", async (original) => ({
  ...(await original<typeof import("@/lib/security/slack-webhook")>()),
  postSlackWebhook: mocks.post,
}));

const destination = "https://hooks.slack.com/services/synthetic/test/value";
const event = {
  id: "fixture",
  orgId: "10000000-0000-4000-8000-000000000001",
  entityId: "10000000-0000-4000-8000-000000000002",
  occurredAt: "2026-07-11T12:00:00.123Z",
  type: "invoice.paid" as const,
  summary: "Invoice paid",
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.organization.mockResolvedValue({
    slackWebhookUrl: destination,
    ownerId: "owner",
  });
});

describe("workspace Slack alerts", () => {
  it("skips disconnected workspaces and respects the owner's event preference", async () => {
    const { sendSlackAlert } = await import("./slack");
    mocks.organization.mockResolvedValueOnce({
      slackWebhookUrl: null,
      ownerId: "owner",
    });
    await expect(sendSlackAlert(event)).resolves.toEqual("skipped");
    mocks.preferences.mockResolvedValue({
      preferences: { "invoice.paid": { slack: false } },
    });
    await expect(sendSlackAlert(event)).resolves.toEqual("skipped");
    expect(mocks.post).not.toHaveBeenCalled();
  });

  it("uses the existing Slack sender without forwarding sensitive data or propagating its errors", async () => {
    const { sendSlackAlert } = await import("./slack");
    mocks.post.mockRejectedValue(new Error(destination));
    await expect(sendSlackAlert(event)).resolves.toEqual("failed");
    expect(mocks.post).toHaveBeenCalledExactlyOnceWith(destination, {
      text: "Invoice paid",
    });
  });
});
