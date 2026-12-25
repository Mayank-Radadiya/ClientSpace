import { beforeEach, describe, expect, it, vi } from "vitest";
import { invoices } from "@/db/schema";
import { updateInvoiceInDb, updateInvoiceStatusInDb } from "./mutations";

const { withRLS, resolveRequestContext, select, update, retrieve, cancel } =
  vi.hoisted(() => ({
    withRLS: vi.fn(),
    resolveRequestContext: vi.fn(),
    select: vi.fn(),
    update: vi.fn(),
    retrieve: vi.fn(),
    cancel: vi.fn(),
  }));
vi.mock("@/db/createDrizzleClient", () => ({ withRLS }));
vi.mock("@/db/requestContext", () => ({ resolveRequestContext }));
vi.mock("@/lib/stripe/server", () => ({
  stripe: { paymentIntents: { retrieve, cancel } },
}));

const invoice = {
  id: "invoice-fixture",
  orgId: "org-fixture",
  clientId: "client-fixture",
  amountCents: 4200,
  currency: "USD",
  stripePaymentIntentId: "pi_fixture",
  status: "sent",
};
const input = {
  clientId: invoice.clientId,
  currency: "USD" as const,
  items: [{ description: "Service", unitPriceCents: 4200, quantity: 1 }],
};

beforeEach(() => {
  vi.resetAllMocks();
  resolveRequestContext.mockResolvedValue({
    orgId: invoice.orgId,
    userId: "user-fixture",
  });
  select.mockResolvedValue([invoice]);
  update.mockResolvedValue([invoice]);
  retrieve.mockResolvedValue({
    id: invoice.stripePaymentIntentId,
    status: "requires_payment_method",
  });
  cancel.mockResolvedValue({ status: "canceled" });
  withRLS.mockImplementation((_ctx, operation) =>
    operation({
      select: () => ({ from: () => ({ where: () => ({ for: select }) }) }),
      update: (table: object) => {
        expect(table).toBe(invoices);
        return {
          set: (values: object) => ({
            where: () => ({ returning: () => update(values) }),
          }),
        };
      },
      delete: () => ({ where: vi.fn() }),
      insert: () => ({ values: vi.fn() }),
    }),
  );
});

describe("invoice mutations and outstanding Stripe payments", () => {
  it.each([
    { currency: "EUR" as const },
    { clientId: "new-client" },
    { items: [{ ...input.items[0]!, unitPriceCents: 1500 }] },
  ])(
    "cancels an outstanding intent before updating payable terms (%o)",
    async (changes) => {
      await updateInvoiceInDb(invoice.orgId, invoice.id, {
        ...input,
        ...changes,
      });
      expect(select).toHaveBeenCalledWith("update");
      expect(retrieve).toHaveBeenCalledWith("pi_fixture");
      expect(cancel).toHaveBeenCalledBefore(update);
      expect(update).toHaveBeenCalledWith(
        expect.objectContaining({ stripePaymentIntentId: null }),
      );
    },
  );

  it.each(["draft", "paid"] as const)(
    "cancels before changing a payable invoice to %s",
    async (status) => {
      await updateInvoiceStatusInDb(invoice.orgId, invoice.id, status);
      expect(cancel).toHaveBeenCalledBefore(update);
      expect(update).toHaveBeenCalledWith(
        expect.objectContaining({ status, stripePaymentIntentId: null }),
      );
    },
  );

  it.each(["processing", "succeeded", "requires_capture"])(
    "blocks invoice changes while Stripe reports %s",
    async (status) => {
      retrieve.mockResolvedValue({ id: invoice.stripePaymentIntentId, status });
      await expect(
        updateInvoiceStatusInDb(invoice.orgId, invoice.id, "paid"),
      ).rejects.toThrow("payment in progress");
      await expect(
        updateInvoiceInDb(invoice.orgId, invoice.id, {
          ...input,
          clientId: "new-client",
        }),
      ).rejects.toThrow("payment in progress");
      expect(cancel).not.toHaveBeenCalled();
      expect(update).not.toHaveBeenCalled();
    },
  );

  it("fails closed when the Stripe client is unavailable for a linked payment", async () => {
    retrieve.mockRejectedValue(new Error("provider configuration unavailable"));
    await expect(
      updateInvoiceStatusInDb(invoice.orgId, invoice.id, "paid"),
    ).rejects.toThrow("Could not verify or cancel");
    expect(update).not.toHaveBeenCalled();
  });

  it("updates an invoice without reaching Stripe when payment terms are unchanged", async () => {
    await updateInvoiceInDb(invoice.orgId, invoice.id, {
      ...input,
      notes: "Updated notes",
    });
    expect(retrieve).not.toHaveBeenCalled();
    expect(update.mock.calls[0]?.[0]).not.toHaveProperty(
      "stripePaymentIntentId",
    );
  });

  it("updates an invoice without reaching Stripe when there is no linked intent", async () => {
    select.mockResolvedValue([{ ...invoice, stripePaymentIntentId: null }]);
    await updateInvoiceStatusInDb(invoice.orgId, invoice.id, "paid");
    expect(retrieve).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalled();
  });
});
