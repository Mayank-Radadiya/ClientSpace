import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  post: vi.fn(),
  organization: vi.fn(),
  preferences: vi.fn(),
  write: vi.fn(),
}));
function transaction(run: (tx: object) => unknown) {
  return run({
    query: {
      organizations: { findFirst: mocks.organization },
      notificationPreferences: { findFirst: mocks.preferences },
    },
    select: () => ({
      from: () => ({ where: () => ({ for: async () => [{ role: "owner" }] }) }),
    }),
    update: () => ({
      set: (values: unknown) => ({ where: () => mocks.write(values) }),
    }),
  });
}

vi.mock("@/db/createDrizzleClient", () => ({
  withSystemRLS: transaction,
  withRLS: (_session: unknown, run: (tx: object) => unknown) =>
    transaction(run),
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

const ctx = {
  orgId: event.orgId,
  userId: "10000000-0000-4000-8000-000000000003",
  role: "owner",
};
const key = Buffer.alloc(32, 42).toString("base64");

afterEach(() => vi.unstubAllEnvs());

describe("Slack destination storage", () => {
  it("encrypts new writes and returns only safe status and test results", async () => {
    vi.stubEnv("WEBHOOK_ENCRYPTION_KEY", key);
    const { getSlackStatus, saveSlackWebhook, testSlackWebhook } =
      await import("./slack");
    expect(await saveSlackWebhook(ctx, destination)).toEqual({ ok: true });
    const stored: string = mocks.write.mock.calls[0]?.[0].slackWebhookUrl;
    expect(stored).toMatch(/^enc:v1:/);
    expect(stored).not.toContain(destination);
    mocks.organization.mockResolvedValue({ slackWebhookUrl: stored });
    expect(await getSlackStatus(ctx)).toEqual({ connected: true });
    expect(await testSlackWebhook(ctx)).toEqual({ ok: true });
    expect(mocks.post).toHaveBeenCalledExactlyOnceWith(destination, {
      text: "ClientSpace Slack test message",
    });
    await expect(
      testSlackWebhook({
        ...ctx,
        orgId: "10000000-0000-4000-8000-000000000009",
      }),
    ).rejects.toMatchObject({ code: "BAD_GATEWAY" });
    expect(mocks.post).toHaveBeenCalledTimes(1);
  });

  it.each([undefined, "invalid"])(
    "fails closed when the key is %s",
    async (raw) => {
      vi.stubEnv("WEBHOOK_ENCRYPTION_KEY", raw);
      const { saveSlackWebhook } = await import("./slack");
      await expect(saveSlackWebhook(ctx, destination)).rejects.toMatchObject({
        code: "SERVICE_UNAVAILABLE",
      });
      expect(mocks.write).not.toHaveBeenCalled();
      await expect(saveSlackWebhook(ctx, "")).resolves.toEqual({ ok: true });
      expect(mocks.write).toHaveBeenCalledWith(
        expect.objectContaining({ slackWebhookUrl: null }),
      );
    },
  );

  it("does not post to a stored legacy destination outside the Slack host policy", async () => {
    mocks.organization.mockResolvedValue({
      slackWebhookUrl: "https://hooks.slack.com.example.test/service",
    });
    const { testSlackWebhook } = await import("./slack");
    await expect(testSlackWebhook(ctx)).rejects.toMatchObject({
      code: "BAD_GATEWAY",
    });
    expect(mocks.post).not.toHaveBeenCalled();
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
