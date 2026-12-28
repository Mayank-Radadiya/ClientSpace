import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { invoices } from "@/db/schema";
import type { NotificationPayload } from "@/inngest/notifications/server";

type NotificationHandler = (args: {
  event: { id: string; data: NotificationPayload };
  runId: string;
  step: {
    sleep: (name: string, duration: string) => Promise<void>;
    run: (name: string, run: () => Promise<unknown>) => Promise<unknown>;
  };
}) => Promise<unknown>;

const mocks = vi.hoisted(() => ({
  sendEmail: vi.fn(),
  sendSlack: vi.fn(),
  insertNotification: vi.fn(),
  updateNotification: vi.fn(),
  withSystemRLS: vi.fn(),
  loadUser: vi.fn(),
  loadOrg: vi.fn(),
  loadMembership: vi.fn(),
  loadPreferences: vi.fn(),
  lock: vi.fn(),
  invoiceWhere: vi.fn(),
  register:
    vi.fn<
      (
        _options: object,
        _trigger: object,
        handler: NotificationHandler,
      ) => unknown
    >(),
}));
vi.mock("@/inngest/client", () => ({
  inngest: { createFunction: mocks.register },
}));
vi.mock("@/lib/resend/server", () => ({
  getResend: () => ({ emails: { send: mocks.sendEmail } }),
}));
vi.mock("@/lib/security/slack-webhook", async (original) => ({
  ...(await original<typeof import("@/lib/security/slack-webhook")>()),
  postSlackWebhook: mocks.sendSlack,
}));
vi.mock("@/db/createDrizzleClient", () => ({
  withSystemRLS: mocks.withSystemRLS,
}));
vi.mock("@/db", () => ({
  db: {
    update: () => ({
      set: (values: object) => ({
        where: () => mocks.updateNotification(values),
      }),
    }),
    query: {
      users: { findFirst: mocks.loadUser },
      organizations: { findFirst: mocks.loadOrg },
      orgMemberships: { findFirst: mocks.loadMembership },
      notificationPreferences: { findFirst: mocks.loadPreferences },
    },
  },
}));
import "./notification-dispatch";

const orgId = "0f2e9d1a-1392-413a-998b-854a012fb4c8";
const invoiceId = "ab03aef9-7b52-4287-8fa3-d3166fa45ecf";
const paymentIntentId = "pi_current";
const payload: NotificationPayload = {
  orgId,
  recipientUserId: "dbf4a7a9-f3a0-4cda-9752-bb57e1ef2321",
  type: "invoice.overdue",
  title: "Payment failed",
  body: "A payment attempt failed.",
  paymentFailure: { invoiceId, paymentIntentId },
};

beforeEach(() => {
  vi.stubEnv("RESEND_API_KEY", "re_test_fixture");
  mocks.updateNotification.mockReset().mockResolvedValue(undefined);
  mocks.sendEmail.mockReset().mockResolvedValue({ error: null });
  mocks.sendSlack.mockReset().mockResolvedValue(undefined);
  mocks.insertNotification
    .mockReset()
    .mockResolvedValue([{ id: "fixture-notification" }]);
  mocks.loadUser.mockResolvedValue({
    name: "Fixture",
    email: "fixture@example.invalid",
  });
  mocks.loadOrg.mockResolvedValue({ id: orgId });
  mocks.loadMembership.mockResolvedValue({ role: "owner" });
  mocks.loadPreferences.mockResolvedValue({
    preferences: {
      "invoice.overdue": { in_app: false, email: true, slack: false },
    },
  });
  mocks.lock
    .mockReset()
    .mockResolvedValue([{ status: "sent", intentId: paymentIntentId }]);
  mocks.invoiceWhere.mockReset().mockReturnValue({ for: mocks.lock });
  mocks.withSystemRLS.mockClear().mockImplementation(async (operation) =>
    operation({
      insert: () => ({
        values: () => ({ returning: mocks.insertNotification }),
      }),
      select: () => ({
        from: (table: object) => {
          expect(table).toBe(invoices);
          return { where: mocks.invoiceWhere };
        },
      }),
    }),
  );
});

afterEach(() => vi.unstubAllEnvs());

function deliver(
  data: NotificationPayload = payload,
  completedSteps = new Map<string, unknown>(),
) {
  const handler = mocks.register.mock.calls[0]?.[2];
  if (!handler) throw new Error("Missing notification worker");
  return handler({
    runId: "fixture-run",
    event: { id: "fixture-event", data },
    step: {
      async run(name, run) {
        if (completedSteps.has(name)) return completedSteps.get(name);
        const result = await run();
        completedSteps.set(name, result);
        return result;
      },
      sleep: async () => {},
    },
  });
}

describe("Stripe payment failure delivery", () => {
  it("skips the queued email when the invoice became paid", async () => {
    mocks.lock.mockResolvedValue([
      { status: "paid", intentId: paymentIntentId },
    ]);
    await deliver();
    const predicate: SQL = mocks.invoiceWhere.mock.calls[0]?.[0];
    expect(new PgDialect().sqlToQuery(predicate).params).toEqual([
      invoiceId,
      orgId,
    ]);
    expect(mocks.lock).toHaveBeenCalledExactlyOnceWith("update");
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });

  it("sends only after reading the current unpaid invoice and matching intent", async () => {
    await deliver();
    expect(mocks.lock).toHaveBeenCalledBefore(mocks.sendEmail);
    expect(mocks.sendEmail).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        to: "fixture@example.invalid",
        subject: "Payment failed",
      }),
      { idempotencyKey: expect.stringContaining("fixture-event") },
    );
  });

  it("skips the email when the invoice has a replacement intent", async () => {
    mocks.lock.mockResolvedValue([{ status: "sent", intentId: "pi_replaced" }]);
    await deliver();
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });

  function enableAllChannels() {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", undefined);
    mocks.loadOrg.mockResolvedValue({
      id: orgId,
      slackWebhookUrl: "https://hooks.slack.com/services/fixture",
    });
    mocks.loadPreferences.mockResolvedValue({
      preferences: {
        "invoice.overdue": { in_app: true, email: true, slack: true },
      },
    });
  }

  it.each([
    { status: "paid", intentId: paymentIntentId },
    { status: "sent", intentId: "pi_replaced" },
  ])(
    "skips each delivery channel for a stale failure ($status)",
    async (invoice) => {
      enableAllChannels();
      mocks.lock.mockResolvedValue([invoice]);
      await expect(deliver()).resolves.toMatchObject({
        ok: true,
        notificationId: null,
      });
      expect(mocks.lock.mock.calls).toEqual([
        ["update"],
        ["update"],
        ["update"],
      ]);
      for (const [predicate] of mocks.invoiceWhere.mock.calls) {
        expect(new PgDialect().sqlToQuery(predicate).params).toEqual([
          invoiceId,
          orgId,
        ]);
      }
      expect(mocks.insertNotification).not.toHaveBeenCalled();
      expect(mocks.sendEmail).not.toHaveBeenCalled();
      expect(mocks.sendSlack).not.toHaveBeenCalled();
    },
  );

  it("writes in-app and posts Slack only while the failed intent remains current", async () => {
    enableAllChannels();
    await expect(deliver()).resolves.toMatchObject({
      ok: true,
      notificationId: "fixture-notification",
    });
    expect(mocks.lock).toHaveBeenCalledBefore(mocks.insertNotification);
    expect(mocks.lock).toHaveBeenCalledBefore(mocks.sendSlack);
    expect(mocks.insertNotification).toHaveBeenCalledOnce();
    expect(mocks.sendSlack).toHaveBeenCalledOnce();
  });

  it("retries Slack independently after email succeeds", async () => {
    enableAllChannels();
    mocks.sendSlack.mockRejectedValueOnce(new Error("Slack unavailable"));
    await expect(deliver()).resolves.toMatchObject({ ok: true });
    expect(mocks.sendEmail).toHaveBeenCalledOnce();
    expect(mocks.sendSlack).toHaveBeenCalledTimes(2);
  });

  it("records terminal Slack failure alongside delivery success", async () => {
    enableAllChannels();
    mocks.sendSlack.mockRejectedValue(new Error("private Slack destination"));
    const steps = new Map<string, unknown>();
    mocks.updateNotification.mockRejectedValueOnce(
      new Error("database unavailable"),
    );
    await expect(deliver(payload, steps)).rejects.toThrow(
      "database unavailable",
    );
    await expect(deliver(payload, steps)).rejects.toThrow(
      "slack: Slack delivery request failed",
    );
    expect(steps.get("record-delivery-failures")).toMatchObject({
      email: { status: "delivered" },
      slack: { status: "failed" },
    });
    expect(mocks.sendEmail).toHaveBeenCalledOnce();
    expect(mocks.sendSlack).toHaveBeenCalledTimes(3);
    expect(mocks.updateNotification).toHaveBeenCalledWith({
      deliveryError: expect.stringContaining("slack"),
    });
    expect(
      mocks.updateNotification.mock.calls[0]?.[0].deliveryError,
    ).not.toContain("private");
  });

  it("reuses the provider idempotency key when email is rate limited", async () => {
    mocks.sendEmail.mockResolvedValueOnce({ error: { statusCode: 429 } });
    await expect(deliver()).resolves.toMatchObject({ ok: true });
    expect(mocks.sendEmail).toHaveBeenCalledTimes(2);
    expect(mocks.sendEmail.mock.calls[0]?.[1]).toEqual(
      mocks.sendEmail.mock.calls[1]?.[1],
    );
  });

  it("surfaces permanent email failure when in-app delivery is disabled", async () => {
    mocks.sendEmail.mockResolvedValue({ error: { statusCode: 422 } });
    const steps = new Map<string, unknown>();
    await expect(deliver(payload, steps)).rejects.toThrow(
      "email: Email provider rejected the notification",
    );
    expect(steps.get("record-delivery-failures")).toMatchObject({
      email: { status: "failed" },
    });
    expect(mocks.sendEmail).toHaveBeenCalledOnce();
    expect(mocks.updateNotification).not.toHaveBeenCalled();
  });

  it("skips all channels for malformed payment failure metadata", async () => {
    enableAllChannels();
    await deliver({
      ...payload,
      paymentFailure: { invoiceId: "invalid", paymentIntentId },
    });
    expect(mocks.lock).not.toHaveBeenCalled();
    expect(mocks.insertNotification).not.toHaveBeenCalled();
    expect(mocks.sendEmail).not.toHaveBeenCalled();
    expect(mocks.sendSlack).not.toHaveBeenCalled();
  });

  it("keeps ordinary overdue notifications on the existing delivery path", async () => {
    await deliver({
      ...payload,
      title: "Invoice overdue",
      paymentFailure: undefined,
    });
    expect(mocks.withSystemRLS).not.toHaveBeenCalled();
    expect(mocks.sendEmail).toHaveBeenCalledOnce();
  });
});

it("delivers a portal CTA to a client for a queued dashboard link", async () => {
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.example.test");
  mocks.loadMembership.mockResolvedValue({ role: "client" });

  await deliver({ ...payload, actionUrl: "https://app.example.test/invoices" });

  expect(mocks.sendEmail).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      html: expect.stringContaining(
        `href="https://app.example.test/switch-org/open?orgId=${orgId}&next=%2Fportal%2Finvoices"`,
      ),
    }),
    { idempotencyKey: expect.any(String) },
  );
});

it("emits first-party email links when a replayed step contains a revoked hostname", async () => {
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.example.test");
  mocks.loadMembership.mockResolvedValue({ role: "client" });
  mocks.loadOrg.mockResolvedValue({
    id: orgId,
    name: "Second workspace",
    slackWebhookUrl: null,
    customDomain: "portal.agency.test",
    customDomainVerified: true,
    customDomainStatus: "active",
  });

  await deliver({
    ...payload,
    actionUrl: "/invoices/details?from=email#total",
  });
  const html = mocks.sendEmail.mock.calls[0]?.[0].html;
  expect(html).toContain(
    `href="https://app.example.test/switch-org/open?orgId=${orgId}&next=%2Fportal%2Finvoices%2Fdetails%3Ffrom%3Demail%23total"`,
  );
  expect(html).toContain(
    `href="https://app.example.test/switch-org/open?orgId=${orgId}&next=%2Fportal%2Fsettings"`,
  );
  expect(html).not.toContain("portal.agency.test");
});
