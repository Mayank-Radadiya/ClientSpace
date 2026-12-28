import { beforeEach, describe, expect, it, vi } from "vitest";
import { invoices } from "@/db/schema";
import {
  deleteInvoicesInDb,
  updateInvoiceInDb,
  updateInvoiceStatusInDb,
} from "./mutations";

const { withRLS, resolveRequestContext, select, update, retrieve, cancel } =
  vi.hoisted(() => ({
    withRLS: vi.fn(),
    resolveRequestContext: vi.fn(),
    select: vi.fn(),
    update: vi.fn(),
    retrieve: vi.fn(),
    cancel: vi.fn(),
  }));
vi.mock("@/inngest/client", () => ({ inngest: { send: vi.fn() } }));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn() }));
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
  pdfRevision: 0,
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
    role: "owner",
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

  it("cancels before marking a payable invoice paid", async () => {
    await updateInvoiceStatusInDb(invoice.orgId, invoice.id, "paid");
    expect(cancel).toHaveBeenCalledBefore(update);
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ status: "paid", stripePaymentIntentId: null }),
    );
  });

  it.each(["sent", "overdue"] as const)(
    "rejects a paid invoice transition to %s after locking",
    async (status) => {
      select.mockResolvedValue([{ ...invoice, status: "paid" }]);
      await expect(
        updateInvoiceStatusInDb(invoice.orgId, invoice.id, status),
      ).rejects.toThrow(`Cannot transition invoice from "paid" to "${status}"`);
      expect(select).toHaveBeenCalledWith("update");
      expect(retrieve).not.toHaveBeenCalled();
      expect(update).not.toHaveBeenCalled();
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

describe("invoice deletion and outstanding Stripe payments", () => {
  const second = {
    ...invoice,
    id: "second-invoice",
    stripePaymentIntentId: "pi_second",
  };
  const deleteParents = vi.fn();
  let currentInvoices: (typeof invoice)[];
  let lineItems: { invoiceId: string }[];

  beforeEach(() => {
    currentInvoices = [{ ...invoice }];
    lineItems = [{ invoiceId: invoice.id }];
    select.mockImplementation(() => currentInvoices.map((row) => ({ ...row })));
    deleteParents.mockImplementation(() => {
      const deleted = currentInvoices.map(({ id }) => ({ id }));
      currentInvoices = [];
      lineItems = [];
      return deleted;
    });
    withRLS.mockImplementation(async (_ctx, operation) => {
      const snapshot = structuredClone({ currentInvoices, lineItems });
      try {
        return await operation({
          query: { timeEntries: { findFirst: async () => undefined } },
          select: () => ({
            from: () => ({
              where: () => ({ orderBy: () => ({ for: select }) }),
            }),
          }),
          delete: (table: object) => {
            expect(table).toBe(invoices);
            return { where: () => ({ returning: deleteParents }) };
          },
        });
      } catch (error) {
        ({ currentInvoices, lineItems } = snapshot);
        throw error;
      }
    });
  });

  it("retires an open intent after locking the invoice and before its line items cascade", async () => {
    await expect(
      deleteInvoicesInDb(invoice.orgId, [invoice.id]),
    ).resolves.toEqual([{ id: invoice.id }]);
    expect(select).toHaveBeenCalledWith("update");
    expect(select).toHaveBeenCalledBefore(retrieve);
    expect(cancel).toHaveBeenCalledExactlyOnceWith("pi_fixture");
    expect(cancel).toHaveBeenCalledBefore(deleteParents);
    expect(lineItems).toHaveLength(0);
  });

  it.each(["processing", "succeeded"])(
    "rejects deletion while Stripe reports %s",
    async (status) => {
      retrieve.mockResolvedValue({ id: invoice.stripePaymentIntentId, status });
      await expect(
        deleteInvoicesInDb(invoice.orgId, [invoice.id]),
      ).rejects.toThrow("payment in progress");
      expect(cancel).not.toHaveBeenCalled();
      expect(deleteParents).not.toHaveBeenCalled();
      expect(lineItems).toHaveLength(1);
    },
  );

  it("rejects a batch containing an invoice outside the locked tenant scope", async () => {
    await expect(
      deleteInvoicesInDb(invoice.orgId, [invoice.id, "unmatched-invoice"]),
    ).rejects.toThrow("Invoices not found or unauthorized");
    expect(retrieve).not.toHaveBeenCalled();
    expect(deleteParents).not.toHaveBeenCalled();
  });

  it("checks the whole batch for paid invoices before contacting Stripe", async () => {
    currentInvoices.push({ ...second, status: "paid" });
    await expect(
      deleteInvoicesInDb(invoice.orgId, [invoice.id, second.id]),
    ).rejects.toThrow("Paid invoices");
    expect(retrieve).not.toHaveBeenCalled();
    expect(deleteParents).not.toHaveBeenCalled();
  });

  it("keeps the entire batch when a later intent is already settling", async () => {
    currentInvoices.push(second);
    lineItems.push({ invoiceId: second.id });
    retrieve
      .mockResolvedValueOnce({
        id: "pi_fixture",
        status: "requires_payment_method",
      })
      .mockResolvedValueOnce({ id: "pi_second", status: "processing" });
    await expect(
      deleteInvoicesInDb(invoice.orgId, [invoice.id, second.id]),
    ).rejects.toThrow("payment in progress");
    expect(cancel).not.toHaveBeenCalled();
    expect(deleteParents).not.toHaveBeenCalled();
    expect(currentInvoices).toHaveLength(2);
    expect(lineItems).toHaveLength(2);
  });

  it("rolls back parent and cascaded line item deletions when a bulk delete fails", async () => {
    currentInvoices.push(second);
    lineItems.push({ invoiceId: second.id });
    retrieve.mockImplementation(async (id: string) => ({
      id,
      status: "requires_payment_method",
    }));
    deleteParents.mockImplementationOnce(() => {
      currentInvoices.shift();
      lineItems.shift();
      throw new Error("database delete failed");
    });

    await expect(
      deleteInvoicesInDb(invoice.orgId, [invoice.id, second.id]),
    ).rejects.toThrow("Failed to delete invoices");
    expect(cancel.mock.calls).toEqual([["pi_fixture"], ["pi_second"]]);
    expect(deleteParents).toHaveBeenCalledOnce();
    expect(currentInvoices.map(({ id }) => id)).toEqual([
      invoice.id,
      second.id,
    ]);
    expect(lineItems.map(({ invoiceId }) => invoiceId)).toEqual([
      invoice.id,
      second.id,
    ]);
  });
});
