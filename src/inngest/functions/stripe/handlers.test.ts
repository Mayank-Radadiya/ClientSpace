import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  activityLogs,
  invoices,
  organizations,
  stripeWebhookEvents,
} from "@/db/schema";
import "./handleAccountUpdated";
import "./handlePaymentFailed";
import "./handlePaymentSucceeded";

type Handler = (input: {
  event: { id: string; data: object };
  step: {
    run: (name: string, fn: () => Promise<unknown>) => Promise<unknown>;
    sendEvent: (name: string, event: object) => Promise<unknown>;
  };
}) => Promise<unknown>;

const {
  handlers,
  sendEvent,
  withSystemRLS,
  activity,
  invoiceWrite,
  accountWrite,
  retrieveAccount,
} = vi.hoisted(() => ({
  handlers: new Map<string, Handler>(),
  sendEvent: vi.fn(),
  withSystemRLS: vi.fn(),
  activity: vi.fn(),
  invoiceWrite: vi.fn(),
  accountWrite: vi.fn(),
  retrieveAccount: vi.fn(),
}));

vi.mock("@/db/createDrizzleClient", () => ({ withSystemRLS }));
vi.mock("@/lib/stripe/server", () => ({
  getStripe: () => ({ accounts: { retrieve: retrieveAccount } }),
}));
vi.mock("@/inngest/client", () => ({
  inngest: {
    send: sendEvent,
    createFunction: (
      _options: object,
      trigger: { event: string },
      handler: Handler,
    ) => handlers.set(trigger.event, handler),
  },
}));

const dialect = new PgDialect();
const orgId = "0f2e9d1a-1392-413a-998b-854a012fb4c8";
const invoiceId = "ab03aef9-7b52-4287-8fa3-d3166fa45ecf";
const ownerId = "5c896540-3f44-471e-b6e5-e27cfd645ec1";
const intentId = "pi_test";
const accountId = "acct_test";
const initialInvoice = {
  id: invoiceId,
  orgId,
  number: 17,
  amountCents: 4200,
  currency: "USD",
  status: "sent",
  stripePaymentIntentId: intentId,
};
const initialOrg = {
  id: orgId,
  ownerId,
  stripeAccountId: accountId,
  stripeOnboardingComplete: false,
};

const success = {
  eventId: "evt_success",
  stripeAccountId: accountId,
  invoiceId,
  paymentIntentId: intentId,
  amount: 4200,
  currency: "usd",
  paymentMethod: "card",
};
const failure = {
  eventId: "evt_failure",
  stripeAccountId: accountId,
  invoiceId,
  paymentIntentId: intentId,
  amount: 4200,
  currency: "usd",
  errorMessage: "Payment attempt failed.",
};
const account = {
  eventId: "evt_account",
  stripeAccountId: accountId,
  chargesEnabled: true,
  payoutsEnabled: false,
};

type Receipt = {
  eventType: string;
  status: string;
  lastError: string | null;
  invoiceId?: string;
  orgId?: string;
  createdAt?: Date;
};

let invoice: typeof initialInvoice;
let org: typeof initialOrg;
let receipts: Record<string, Receipt>;
let activityRows: object[];
let failReceiptWrite: boolean;

function apply(name: string, data: object, memo = new Map<string, unknown>()) {
  const handler = handlers.get(name);
  if (!handler) throw new Error("Missing test handler");
  return handler({
    event: { id: "fixture-inngest-id", data },
    step: {
      run: async (name, fn) => {
        if (memo.has(name)) return memo.get(name);
        const result = await fn();
        memo.set(name, result);
        return result;
      },
      sendEvent,
    },
  });
}

function matchingInvoice(where: SQL) {
  const { params } = dialect.sqlToQuery(where);
  const expected =
    params.includes(invoice.id) ||
    params.includes(invoice.stripePaymentIntentId);
  return expected
    ? [{ ...invoice, intentId: invoice.stripePaymentIntentId }]
    : [];
}

beforeEach(() => {
  vi.clearAllMocks();
  sendEvent.mockReset().mockResolvedValue({ ids: ["notification-id"] });
  invoice = { ...initialInvoice };
  activityRows = [];
  failReceiptWrite = false;
  retrieveAccount
    .mockReset()
    .mockResolvedValue({ id: accountId, charges_enabled: true });
  org = { ...initialOrg };
  receipts = {
    [success.eventId]: {
      eventType: "payment_intent.succeeded",
      createdAt: new Date("2026-12-26T10:00:00.000Z"),
      status: "received",
      lastError: null,
    },
    [failure.eventId]: {
      eventType: "payment_intent.payment_failed",
      createdAt: new Date("2026-12-26T10:00:00.000Z"),
      status: "received",
      lastError: null,
    },
    [account.eventId]: {
      eventType: "account.updated",
      status: "received",
      lastError: null,
    },
  };

  withSystemRLS.mockImplementation(async (operation) => {
    const snapshot = structuredClone({ invoice, org, receipts, activityRows });
    try {
      return await operation({
        select: () => ({
          from: (table: object) => ({
            where: (where: SQL) => {
              const { params } = dialect.sqlToQuery(where);
              return {
                for: () => {
                  if (table === invoices) return matchingInvoice(where);
                  const receipt = receipts[String(params[0])];
                  return receipt?.eventType === params[1]
                    ? [{ ...receipt }]
                    : [];
                },
                limit: () => ({
                  for: () => (params[0] === org.stripeAccountId ? [org] : []),
                }),
              };
            },
          }),
        }),
        query: { organizations: { findFirst: () => org } },
        insert: (table: object) => ({
          values: (values: { metadata: SQL }) => {
            expect(table).toBe(activityLogs);
            const [metadata] = dialect.sqlToQuery(values.metadata).params;
            const row = { ...values, metadata: JSON.parse(String(metadata)) };
            activityRows.push(row);
            activity(row);
          },
        }),
        update: (table: object) => ({
          set: (values: Record<string, unknown>) => ({
            where: (where: SQL) => {
              const { params, sql } = dialect.sqlToQuery(where);
              if (table === stripeWebhookEvents) {
                const receipt = receipts[String(params[0])];
                if (
                  receipt &&
                  (params.length === 1 ||
                    (receipt.status === params[1] &&
                      receipt.lastError === params[2]))
                ) {
                  Object.assign(receipt, values);
                  if (failReceiptWrite) throw new Error("receipt write failed");
                }
                return;
              }
              if (table === organizations) {
                expect(sql).toContain(
                  '"organizations"."stripe_onboarding_complete" <>',
                );
                if (
                  params[0] === org.id &&
                  params[1] === org.stripeAccountId &&
                  params[2] !== org.stripeOnboardingComplete
                ) {
                  Object.assign(org, values);
                  accountWrite(values);
                }
                return;
              }
              expect(table).toBe(invoices);
              expect(sql).toContain('"invoices"."status"');
              return {
                returning: () => {
                  if (
                    !params.includes(invoice.id) ||
                    !params.includes(invoice.orgId) ||
                    !params.includes(invoice.stripePaymentIntentId) ||
                    !params.includes(invoice.status)
                  )
                    return [];
                  Object.assign(invoice, values);
                  invoiceWrite(values);
                  return [{ id: invoice.id }];
                },
              };
            },
          }),
        }),
      });
    } catch (error) {
      ({ invoice, org, receipts, activityRows } = snapshot);
      throw error;
    }
  });
});

describe("Stripe event workers", () => {
  it("marks an invoice paid and emits activity and notification once", async () => {
    await apply("stripe/payment.succeeded", success);
    await apply("stripe/payment.succeeded", success);
    expect(invoice.status).toBe("paid");
    expect(invoiceWrite).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ status: "paid", paymentMethod: "card" }),
    );
    expect(receipts[success.eventId]).toMatchObject({
      status: "processed",
      lastError: null,
      invoiceId,
      orgId,
    });
    expect(activity).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        eventType: "invoice.paid",
        metadata: { event: "invoice.paid", invoiceNumber: 17 },
      }),
    );
    expect(
      sendEvent.mock.calls.filter(([step]) => step === "notify-owner"),
    ).toHaveLength(1);
    expect(sendEvent).toHaveBeenCalledWith(
      "notify-owner",
      expect.objectContaining({
        id: "stripe-payment-succeeded-notification:evt_success",
        name: "notifications/dispatch",
        data: expect.objectContaining({
          orgId,
          recipientUserId: ownerId,
          type: "invoice.paid",
        }),
      }),
    );
  });

  it("queues a minimal invoice event after commit and deduplicates Stripe replay", async () => {
    await apply("stripe/payment.succeeded", success);
    await apply("stripe/payment.succeeded", success);

    const outgoing = sendEvent.mock.calls.filter(
      ([step]) => step === "dispatch-outbound-event",
    );
    expect(outgoing).toEqual([
      [
        "dispatch-outbound-event",
        expect.objectContaining({
          name: "webhooks/event",
          data: {
            id: expect.stringMatching(/^v1\./),
            type: "invoice.paid",
            orgId,
            entityId: invoiceId,
            occurredAt: expect.any(String),
            summary: "Invoice paid",
          },
        }),
      ],
    ]);
    expect(invoice.status).toBe("paid");
  });

  it("resumes an unacknowledged notification with the same ID and no repeated activity", async () => {
    sendEvent.mockRejectedValueOnce(new Error("connection unavailable"));
    await expect(apply("stripe/payment.succeeded", success)).rejects.toThrow(
      "connection unavailable",
    );
    expect(receipts[success.eventId]?.lastError).toBe(
      "notification_enqueue_pending",
    );
    await apply("stripe/payment.succeeded", success);
    expect(invoiceWrite).toHaveBeenCalledOnce();
    expect(activity).toHaveBeenCalledOnce();
    expect(sendEvent.mock.calls[0]).toEqual(sendEvent.mock.calls[1]);
    expect(receipts[success.eventId]?.lastError).toBeNull();
  });

  it.each([{ amount: 4201 }, { currency: "eur" }])(
    "records a settlement mismatch (%o)",
    async (mismatch) => {
      const log = vi.spyOn(console, "warn").mockImplementation(() => {});
      try {
        await apply("stripe/payment.succeeded", { ...success, ...mismatch });
        expect(receipts[success.eventId]).toMatchObject({
          status: "failed",
          lastError: "payment_total_mismatch",
        });
        expect(invoiceWrite).not.toHaveBeenCalled();
        expect(activity).not.toHaveBeenCalled();
        expect(sendEvent).not.toHaveBeenCalled();
        expect(log).toHaveBeenCalledExactlyOnceWith(
          "[stripe-payment] Invoice total or currency mismatch",
        );
      } finally {
        log.mockRestore();
      }
    },
  );

  it("ignores a late failure after payment", async () => {
    invoice.status = "paid";
    await apply("stripe/payment.failed", failure);
    expect(invoice.status).toBe("paid");
    expect(receipts[failure.eventId]).toMatchObject({
      status: "ignored",
      lastError: null,
    });
    expect(invoiceWrite).not.toHaveBeenCalled();
    expect(activity).not.toHaveBeenCalled();
    expect(sendEvent).not.toHaveBeenCalled();
  });

  it("logs an accepted failure once with its own metadata discriminator", async () => {
    invoice.status = "overdue";
    await apply("stripe/payment.failed", failure);
    await apply("stripe/payment.failed", failure);
    expect(invoice.status).toBe("overdue");
    expect(activity).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        eventType: "invoice.payment_failed",
        metadata: {
          event: "invoice.payment_failed",
          invoiceNumber: 17,
          amountCents: 4200,
        },
      }),
    );
    expect(
      sendEvent.mock.calls.filter(([event]) => typeof event === "object"),
    ).toHaveLength(1);
    expect(sendEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          orgId,
          paymentFailure: { invoiceId, paymentIntentId: intentId },
        }),
      }),
    );
    expect(receipts[failure.eventId]).toMatchObject({
      status: "processed",
      lastError: null,
    });
  });

  it("skips a failure notification when a paid transition follows the memoized invoice step", async () => {
    invoice.status = "overdue";
    const memo = new Map<string, unknown>();
    sendEvent.mockRejectedValueOnce(new Error("enqueue failed"));
    await expect(apply("stripe/payment.failed", failure, memo)).rejects.toThrow(
      "enqueue failed",
    );
    expect(memo.has("apply-payment")).toBe(true);

    await apply("stripe/payment.succeeded", success);
    await apply("stripe/payment.failed", failure, memo);
    expect(invoice.status).toBe("paid");
    expect(receipts[failure.eventId]?.lastError).toBeNull();
    const historicalFailures = sendEvent.mock.calls.filter(
      ([step, value]) =>
        step === "dispatch-outbound-event" &&
        value?.data?.type === "invoice.payment_failed",
    );
    expect(historicalFailures).toHaveLength(1);
    expect(historicalFailures[0]?.[1].data).toMatchObject({
      entityId: invoiceId,
      slackPaymentIntentId: intentId,
    });
    expect(
      sendEvent.mock.calls.filter(([event]) => event?.data?.paymentFailure),
    ).toHaveLength(1);
  });

  it("emits the first failure on a sent invoice without a status write or duplicate receipt", async () => {
    await apply("stripe/payment.failed", failure);
    await apply("stripe/payment.failed", failure);

    expect(invoice.status).toBe("sent");
    expect(invoiceWrite).not.toHaveBeenCalled();
    expect(activity).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ eventType: "invoice.payment_failed" }),
    );
    expect(sendEvent).toHaveBeenCalledWith(
      "dispatch-outbound-event",
      expect.objectContaining({
        name: "webhooks/event",
        data: expect.objectContaining({
          type: "invoice.payment_failed",
          entityId: invoiceId,
        }),
      }),
    );
    expect(
      sendEvent.mock.calls.filter(
        ([step]) => step === "dispatch-outbound-event",
      ),
    ).toHaveLength(1);
    expect(receipts[failure.eventId]?.status).toBe("processed");
  });

  it.each([{ amount: 4199 }, { currency: "eur" }])(
    "ignores a failed payment for mismatched totals (%o)",
    async (mismatch) => {
      invoice.status = "overdue";
      await apply("stripe/payment.failed", { ...failure, ...mismatch });
      expect(receipts[failure.eventId]).toMatchObject({
        status: "failed",
        lastError: "payment_total_mismatch",
      });
      expect(invoice.status).toBe("overdue");
      expect(activity).not.toHaveBeenCalled();
      expect(sendEvent).not.toHaveBeenCalled();
    },
  );

  it("rolls back invoice, activity and receipt together when the receipt write fails", async () => {
    failReceiptWrite = true;
    await expect(apply("stripe/payment.succeeded", success)).rejects.toThrow(
      "receipt write failed",
    );
    expect(invoice.status).toBe("sent");
    expect(activityRows).toHaveLength(0);
    expect(receipts[success.eventId]?.status).toBe("received");
    expect(sendEvent).not.toHaveBeenCalled();

    failReceiptWrite = false;
    await apply("stripe/payment.succeeded", success);
    expect(invoice.status).toBe("paid");
    expect(activityRows).toHaveLength(1);
    expect(receipts[success.eventId]?.status).toBe("processed");
  });

  it("ignores a failure belonging to an earlier intent", async () => {
    await apply("stripe/payment.failed", {
      ...failure,
      paymentIntentId: "pi_superseded",
    });
    expect(receipts[failure.eventId]).toMatchObject({
      status: "ignored",
      lastError: "not_current_payment_intent",
    });
    expect(activity).not.toHaveBeenCalled();
    expect(sendEvent).not.toHaveBeenCalled();
  });

  it("updates the matching Connect account once across duplicates and repeated state", async () => {
    await apply("stripe/account.updated", account);
    await apply("stripe/account.updated", account);
    receipts.evt_account_again = {
      eventType: "account.updated",
      status: "received",
      lastError: null,
    };
    await apply("stripe/account.updated", {
      ...account,
      eventId: "evt_account_again",
    });
    expect(org.stripeOnboardingComplete).toBe(true);
    expect(accountWrite).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ stripeOnboardingComplete: true }),
    );
    expect(receipts[account.eventId]).toMatchObject({
      status: "processed",
      orgId,
    });
    expect(receipts.evt_account_again).toMatchObject({
      status: "processed",
      orgId,
    });
  });

  it("reconciles current Connect readiness when the older snapshot arrives last", async () => {
    receipts.evt_older = {
      eventType: "account.updated",
      status: "received",
      lastError: null,
    };
    await apply("stripe/account.updated", account);
    await apply("stripe/account.updated", {
      ...account,
      eventId: "evt_older",
      chargesEnabled: false,
    });
    expect(retrieveAccount.mock.calls).toEqual([[accountId], [accountId]]);
    expect(org.stripeOnboardingComplete).toBe(true);
    expect(accountWrite).toHaveBeenCalledOnce();
    expect(receipts.evt_older?.status).toBe("processed");
  });

  it("ignores an account update for an unknown connected account", async () => {
    await apply("stripe/account.updated", {
      ...account,
      stripeAccountId: "acct_unknown",
    });
    expect(receipts[account.eventId]).toMatchObject({
      status: "ignored",
      lastError: "connected_account_not_found",
    });
    expect(accountWrite).not.toHaveBeenCalled();
  });
});
