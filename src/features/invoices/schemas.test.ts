import { expect, it, vi } from "vitest";
import { partitionInvoicesByCurrency } from "@/features/reports/lib/report-format";
import { isSupportedTotal } from "@/features/recurring-invoices/schemas";
import {
  calculateTotals,
  createInvoiceSchema,
  editInvoiceSchema,
  updateInvoiceInputSchema,
  updateInvoiceStatusSchema,
} from "./schemas";

const id = "10000000-0000-4000-8000-000000000001";
const item = (quantity: number, unitPriceCents: number) => ({
  description: "Service",
  quantity,
  unitPriceCents,
});
const input = {
  id,
  clientId: id,
  currency: "USD",
  taxRateBasisPoints: 0,
  items: [item(1, 2147483647)],
};

it("rounds half cents per line before applying tax", () => {
  expect(calculateTotals([item(0.29, 50), item(1.15, 50)], 5000)).toEqual({
    subtotal: 73,
    tax: 37,
    total: 110,
  });
});
for (const [name, schema] of [
  ["create", createInvoiceSchema],
  ["edit", editInvoiceSchema],
] as const) {
  it(name + " checks line, aggregate, tax and storage bounds", () => {
    expect(schema.safeParse(input).success).toBe(true);
    for (const items of [
      [item(1, 2147483648)],
      [item(2, 1100000000)],
      [...input.items, item(1, 1)],
      [item(100000000, 1)],
      [item(99999999.99, 2147483647)],
    ]) {
      expect(schema.safeParse({ ...input, items }).success).toBe(false);
    }
    expect(schema.safeParse({ ...input, taxRateBasisPoints: 1 }).success).toBe(
      false,
    );
    expect(
      isSupportedTotal({ lineItems: [item(2, 1100000000)], taxRateBp: 0 }),
    ).toBe(false);
  });
  it(name + " accepts only real calendar dates", () => {
    for (const dueDate of [
      "2026-02-30",
      "2026-02-29",
      "1900-02-29",
      "0000-01-01",
    ])
      expect(schema.safeParse({ ...input, dueDate }).success).toBe(false);
    expect(schema.parse({ ...input, dueDate: "2028-02-29" }).dueDate).toBe(
      "2028-02-29",
    );
  });
}
it("accepts only supported status transitions and no document metadata", () => {
  for (const status of ["paid", "sent", "overdue", "draft"]) {
    const allowed = ["sent", "paid"].includes(status);
    expect(updateInvoiceInputSchema.safeParse({ id, status }).success).toBe(
      allowed,
    );
    expect(
      updateInvoiceStatusSchema.safeParse({ invoiceId: id, status }).success,
    ).toBe(allowed);
    expect(
      updateInvoiceInputSchema.safeParse({ id, status, pdfUrl: "bad" }).success,
    ).toBe(false);
    expect(
      updateInvoiceStatusSchema.safeParse({
        invoiceId: id,
        status,
        pdfUrl: "bad",
      }).success,
    ).toBe(false);
  }
});
it("counts only unpaid invoices past the UTC due date in reports", () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date("2028-03-01T00:00:00Z"));
    const rows = ["2028-02-29", "2028-03-01", null].map((dueDate) => ({
      currency: "USD",
      amountCents: 15,
      status: "sent",
      dueDate,
    }));
    expect(
      partitionInvoicesByCurrency([
        ...rows,
        { ...rows[0]!, status: "paid" },
      ])[0],
    ).toMatchObject({
      overdueCount: 1,
      overdueCents: 15,
      outstandingCents: 45,
    });
  } finally {
    vi.useRealTimers();
  }
});
