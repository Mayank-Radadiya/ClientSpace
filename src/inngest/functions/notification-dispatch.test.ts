import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { invoices } from "@/db/schema";
import type { NotificationPayload } from "@/lib/notifications/server";

type NotificationHandler = (args: {
  event: { data: NotificationPayload };
  step: {
    run: (name: string, run: () => Promise<unknown>) => Promise<unknown>;
  };
}) => Promise<unknown>;

const mocks = vi.hoisted(() => ({
  sendEmail: vi.fn(),
  withSystemRLS: vi.fn(),
  loadUser: vi.fn(),
  loadOrg: vi.fn(),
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
vi.mock("@/db/createDrizzleClient", () => ({
  withSystemRLS: mocks.withSystemRLS,
}));
vi.mock("@/db", () => ({
  db: {
    query: {
      users: { findFirst: mocks.loadUser },
      organizations: { findFirst: mocks.loadOrg },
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
  mocks.sendEmail.mockReset().mockResolvedValue({ error: null });
  mocks.loadUser.mockResolvedValue({
    name: "Fixture",
    email: "fixture@example.invalid",
  });
  mocks.loadOrg.mockResolvedValue({ id: orgId });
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

function deliver(data: NotificationPayload = payload) {
  const handler = mocks.register.mock.calls[0]?.[2];
  if (!handler) throw new Error("Missing notification worker");
  return handler({ event: { data }, step: { run: (_name, run) => run() } });
}

describe("Stripe failure email delivery", () => {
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
    );
  });

  it("skips the email when the invoice has a replacement intent", async () => {
    mocks.lock.mockResolvedValue([{ status: "sent", intentId: "pi_replaced" }]);
    await deliver();
    expect(mocks.sendEmail).not.toHaveBeenCalled();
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
