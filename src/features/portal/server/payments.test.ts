import Stripe from "stripe";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createInvoicePaymentIntent,
  getInvoicePaymentStatus,
} from "./payments";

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
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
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
  metadata: {
    invoiceId: input.invoiceId,
    clientId: client.id,
    orgId: client.orgId,
  },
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
      "draft",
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
        {
          idempotencyKey: expect.stringMatching(
            /^invoice:invoice-fixture:v2:[0-9a-f]{64}$/,
          ),
        },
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
      idempotencyKey: expect.stringMatching(
        /^invoice:invoice-fixture:v2:[0-9a-f]{64}$/,
      ),
    });
    expect(retrieve).not.toHaveBeenCalled();
  });

  it.each([
    { metadata: { ...platformIntent.metadata, clientId: "other-client" } },
    { metadata: { ...platformIntent.metadata, orgId: "other-org" } },
    { transfer_data: { destination: "acct_other" } },
  ])(
    "does not reuse an intent with mismatched ownership (%o)",
    async (mismatch) => {
      retrieve.mockResolvedValue({ ...platformIntent, ...mismatch });
      await expect(createInvoicePaymentIntent(input)).resolves.toMatchObject({
        clientSecret: "new-secret",
      });
      expect(cancel).toHaveBeenCalledWith("pi_current");
    },
  );

  it("survives a DB rollback followed by changed Stripe creation parameters", async () => {
    selectInvoice.mockResolvedValue([
      { ...invoice, stripePaymentIntentId: null },
    ]);
    update.mockRejectedValueOnce(new Error("transaction rolled back"));
    await expect(createInvoicePaymentIntent(input)).rejects.toMatchObject({
      code: "INTERNAL_SERVER_ERROR",
    });
    const firstKey = create.mock.calls[0]?.[1].idempotencyKey;

    const reassigned = { ...client, id: "new-client" };
    findVisibleInvoice.mockResolvedValue({ clientId: reassigned.id });
    findOrg.mockResolvedValue({
      stripeAccountId: "acct_new",
      stripeOnboardingComplete: true,
    });
    await createInvoicePaymentIntent({ ...input, client: reassigned });
    const secondCall = create.mock.calls[1];
    expect(secondCall?.[1].idempotencyKey).not.toBe(firstKey);
    expect(secondCall?.[0]).toMatchObject({
      metadata: { clientId: reassigned.id },
      transfer_data: { destination: "acct_new" },
    });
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
      idempotencyKey: expect.stringMatching(
        /^invoice:invoice-fixture:v2:[0-9a-f]{64}$/,
      ),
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

describe("portal settlement status", () => {
  it("only confirms payment once the persisted invoice is paid", async () => {
    findVisibleInvoice
      .mockResolvedValueOnce(invoice)
      .mockResolvedValueOnce({ ...invoice, status: "paid" });
    retrieve.mockResolvedValue({ ...platformIntent, status: "succeeded" });
    const check = () =>
      getInvoicePaymentStatus(input.userId, client, input.invoiceId);

    await expect(check()).resolves.toBe("settling");
    await expect(check()).resolves.toBe("paid");
    expect(retrieve).toHaveBeenCalledExactlyOnceWith("pi_current");
  });

  it("keeps processing separate from a failed payment attempt and verifies ownership", async () => {
    findVisibleInvoice.mockResolvedValue(invoice);
    retrieve
      .mockResolvedValueOnce({ ...platformIntent, status: "processing" })
      .mockResolvedValueOnce(platformIntent)
      .mockResolvedValueOnce({
        ...platformIntent,
        metadata: { ...platformIntent.metadata, orgId: "other" },
      });
    const check = () =>
      getInvoicePaymentStatus(input.userId, client, input.invoiceId);

    await expect(check()).resolves.toBe("settling");
    await expect(check()).resolves.toBe("failed");
    await expect(check()).resolves.toBe("unavailable");
    const where = findVisibleInvoice.mock.calls[0]![0].where as SQL;
    expect(new PgDialect().sqlToQuery(where).params).toEqual([
      invoice.id,
      client.orgId,
      client.id,
      "draft",
    ]);
  });
});
