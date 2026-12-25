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
} = vi.hoisted(() => ({
  handlers: new Map<string, Handler>(),
  sendEvent: vi.fn(),
  withSystemRLS: vi.fn(),
  activity: vi.fn(),
  invoiceWrite: vi.fn(),
  accountWrite: vi.fn(),
}));

vi.mock("@/db/createDrizzleClient", () => ({ withSystemRLS }));
vi.mock("@/inngest/client", () => ({
  inngest: {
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
};

let invoice: typeof initialInvoice;
let org: typeof initialOrg;
let receipts: Record<string, Receipt>;

function apply(name: string, data: object) {
  const handler = handlers.get(name);
  if (!handler) throw new Error("Missing test handler");
  return handler({
    event: { id: "fixture-inngest-id", data },
    step: { run: (_name, fn) => fn(), sendEvent },
  });
}

function matchingInvoice(where: SQL) {
  const { params } = dialect.sqlToQuery(where);
  const expected =
    params.includes(invoice.id) ||
    params.includes(invoice.stripePaymentIntentId);
  return expected ? [{ ...invoice }] : [];
}

beforeEach(() => {
  vi.clearAllMocks();
  sendEvent.mockReset().mockResolvedValue({ ids: ["notification-id"] });
  invoice = { ...initialInvoice };
  org = { ...initialOrg };
  receipts = {
    [success.eventId]: {
      eventType: "payment_intent.succeeded",
      status: "received",
      lastError: null,
    },
    [failure.eventId]: {
      eventType: "payment_intent.payment_failed",
      status: "received",
      lastError: null,
    },
    [account.eventId]: {
      eventType: "account.updated",
      status: "received",
      lastError: null,
    },
  };

  withSystemRLS.mockImplementation((operation) =>
    operation({
      select: () => ({
        from: (table: object) => ({
          where: (where: SQL) => {
            const { params } = dialect.sqlToQuery(where);
            return {
              for: () => {
                if (table === invoices) return matchingInvoice(where);
                const receipt = receipts[String(params[0])];
                return receipt?.eventType === params[1] ? [{ ...receipt }] : [];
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
          activity({ ...values, metadata: JSON.parse(String(metadata)) });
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
            expect(sql).toContain('"invoices"."status" in');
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
    }),
  );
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
    expect(sendEvent).toHaveBeenCalledExactlyOnceWith(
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
          "[stripe-payment] Settlement total or currency mismatch",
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
    expect(invoice.status).toBe("sent");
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
    expect(sendEvent).toHaveBeenCalledOnce();
    expect(receipts[failure.eventId]).toMatchObject({
      status: "processed",
      lastError: null,
    });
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
