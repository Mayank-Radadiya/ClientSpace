import Stripe from "stripe";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createInvoicePaymentIntent } from "./payments";

const {
  withRLS,
  withSystemRLS,
  findVisibleInvoice,
  selectWhere,
  selectInvoice,
  findOrg,
  update,
  retrieve,
  cancel,
  create,
} = vi.hoisted(() => ({
  withRLS: vi.fn(),
  withSystemRLS: vi.fn(),
  findVisibleInvoice: vi.fn(),
  selectWhere: vi.fn(),
  selectInvoice: vi.fn(),
  findOrg: vi.fn(),
  update: vi.fn(),
  retrieve: vi.fn(),
  cancel: vi.fn(),
  create: vi.fn(),
}));
vi.mock("@/db/createDrizzleClient", () => ({ withRLS, withSystemRLS }));
vi.mock("@/lib/stripe/server", () => ({
  stripe: { paymentIntents: { retrieve, cancel, create } },
}));

const client = { id: "client-fixture", orgId: "org-fixture" };
const input = { userId: "user-fixture", client, invoiceId: "invoice-fixture" };
const invoice = {
  id: input.invoiceId,
  clientId: client.id,
  number: 17,
  status: "sent",
  amountCents: 5800,
  currency: "USD",
  stripePaymentIntentId: "pi_current",
};
const platformIntent = {
  id: "pi_current",
  status: "requires_payment_method",
  amount: 5800,
  currency: "usd",
  on_behalf_of: "acct_fixture",
  transfer_data: { destination: "acct_fixture" },
  client_secret: "current-secret",
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY", "pk_test_fixture");
  findVisibleInvoice.mockResolvedValue({ clientId: client.id });
  selectInvoice.mockResolvedValue([invoice]);
  findOrg.mockResolvedValue({
    stripeAccountId: "acct_fixture",
    stripeOnboardingComplete: true,
  });
  retrieve.mockResolvedValue(platformIntent);
  create.mockResolvedValue({
    ...platformIntent,
    id: "pi_replacement",
    client_secret: "new-secret",
  });
  withRLS.mockImplementation((_context, operation) =>
    operation({
      query: { invoices: { findFirst: findVisibleInvoice } },
    }),
  );
  selectWhere.mockReturnValue({ for: selectInvoice });
  update.mockResolvedValue([{ id: invoice.id }]);
  withSystemRLS.mockImplementation((operation) =>
    operation({
      select: () => ({
        from: () => ({ where: selectWhere }),
      }),
      query: { organizations: { findFirst: findOrg } },
      update: () => ({
        set: (values: object) => ({
          where: () => ({ returning: () => update(values) }),
        }),
      }),
    }),
  );
});

afterEach(() => vi.unstubAllEnvs());

describe("portal Stripe payments", () => {
  it("retrieves the destination charge on the platform and reuses a matching intent", async () => {
    await expect(createInvoicePaymentIntent(input)).resolves.toEqual({
      clientSecret: "current-secret",
      publishableKey: "pk_test_fixture",
      amount: 5800,
      currency: "usd",
    });
    expect(retrieve).toHaveBeenCalledExactlyOnceWith("pi_current");
    expect(withRLS.mock.calls[0]?.[0]).toEqual({
      userId: input.userId,
      orgId: client.orgId,
    });
    expect(selectInvoice).toHaveBeenCalledWith("update");
    const predicate: SQL = selectWhere.mock.calls[0]?.[0];
    expect(new PgDialect().sqlToQuery(predicate).params).toEqual([
      input.invoiceId,
      client.orgId,
      client.id,
    ]);
    expect(create).not.toHaveBeenCalled();
  });

  it.each(["draft", "void", "paid"])(
    "rejects payment for a %s invoice",
    async (status) => {
      selectInvoice.mockResolvedValue([{ ...invoice, status }]);
      await expect(createInvoicePaymentIntent(input)).rejects.toMatchObject({
        code: "BAD_REQUEST",
      });
      expect(retrieve).not.toHaveBeenCalled();
      expect(create).not.toHaveBeenCalled();
    },
  );

  it("checks the invoice belongs to the portal client before contacting Stripe", async () => {
    findVisibleInvoice.mockResolvedValue({ clientId: "another-client" });
    await expect(createInvoicePaymentIntent(input)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(withSystemRLS).not.toHaveBeenCalled();
    expect(retrieve).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it.each([{ amount: 5200 }, { currency: "eur" }])(
    "supersedes a stale intent (%o)",
    async (mismatch) => {
      retrieve.mockResolvedValue({ ...platformIntent, ...mismatch });
      await expect(createInvoicePaymentIntent(input)).resolves.toMatchObject({
        clientSecret: "new-secret",
      });
      expect(cancel).toHaveBeenCalledExactlyOnceWith("pi_current");
      expect(cancel).toHaveBeenCalledBefore(create);
      expect(create).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          amount: 5800,
          currency: "usd",
          on_behalf_of: "acct_fixture",
          transfer_data: { destination: "acct_fixture" },
        }),
        { idempotencyKey: "invoice:invoice-fixture:5800:usd:v1:pi_current" },
      );
      expect(update).toHaveBeenCalledExactlyOnceWith({
        stripePaymentIntentId: "pi_replacement",
      });
    },
  );

  it("creates a fresh intent with a stable invoice and totals key", async () => {
    selectInvoice.mockResolvedValue([
      { ...invoice, stripePaymentIntentId: null, status: "overdue" },
    ]);
    await createInvoicePaymentIntent(input);
    expect(create).toHaveBeenCalledWith(expect.anything(), {
      idempotencyKey: "invoice:invoice-fixture:5800:usd:v1",
    });
    expect(retrieve).not.toHaveBeenCalled();
  });

  it("does not expose a new client secret before persisting the Stripe intent", async () => {
    selectInvoice.mockResolvedValue([
      { ...invoice, stripePaymentIntentId: null },
    ]);
    update.mockResolvedValue([]);
    await expect(createInvoicePaymentIntent(input)).rejects.toMatchObject({
      code: "INTERNAL_SERVER_ERROR",
    });
  });

  it("replaces a canceled intent without retrying its original create key", async () => {
    retrieve.mockResolvedValue({ ...platformIntent, status: "canceled" });
    await expect(createInvoicePaymentIntent(input)).resolves.toMatchObject({
      clientSecret: "new-secret",
    });
    expect(cancel).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledWith(expect.anything(), {
      idempotencyKey: "invoice:invoice-fixture:5800:usd:v1:pi_current",
    });
  });

  it.each(["processing", "succeeded", "requires_capture"])(
    "never replaces an intent with status %s",
    async (status) => {
      retrieve.mockResolvedValue({ ...platformIntent, amount: 1, status });
      await expect(createInvoicePaymentIntent(input)).rejects.toMatchObject({
        code: "CONFLICT",
      });
      expect(cancel).not.toHaveBeenCalled();
      expect(create).not.toHaveBeenCalled();
    },
  );

  it("recovers a missing intent but does not replace one after an uncertain retrieval", async () => {
    retrieve.mockRejectedValueOnce(new Error("timeout"));
    await expect(createInvoicePaymentIntent(input)).rejects.toMatchObject({
      code: "BAD_GATEWAY",
    });
    expect(create).not.toHaveBeenCalled();

    retrieve.mockRejectedValueOnce(
      new Stripe.errors.StripeInvalidRequestError({
        type: "invalid_request_error",
        code: "resource_missing",
      }),
    );
    await expect(createInvoicePaymentIntent(input)).resolves.toMatchObject({
      clientSecret: "new-secret",
    });
  });

  it("does not create another intent when a stale one could already be settling", async () => {
    retrieve.mockResolvedValue({ ...platformIntent, amount: 1 });
    cancel.mockRejectedValueOnce(new Error("intent is no longer cancelable"));
    await expect(createInvoicePaymentIntent(input)).rejects.toMatchObject({
      code: "CONFLICT",
    });
    expect(create).not.toHaveBeenCalled();
  });
});
