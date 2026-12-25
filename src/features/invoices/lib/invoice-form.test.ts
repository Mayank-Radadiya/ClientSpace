import { describe, expect, it } from "vitest";
import {
  calculateTotals,
  createInvoiceSchema,
  invoiceLineItemSchema,
} from "../schemas";
import {
  INVOICE_DECIMAL_STEP,
  stepInvoiceQuantity,
  taxBasisPoints,
} from "./invoice-form";

describe("invoice form decimal inputs", () => {
  it("accepts 5.25 percent in hundredth-percent steps and calculates the invoice tax", () => {
    const rate = 5.25;
    const basisPoints = taxBasisPoints(String(rate));
    const items = [
      { description: "Design", quantity: 1, unitPriceCents: 10000 },
    ];

    expect(rate / INVOICE_DECIMAL_STEP).toBe(525);
    expect(basisPoints).toBe(525);
    expect(
      createInvoiceSchema.safeParse({
        clientId: "33333333-3333-4333-8333-333333333333",
        currency: "USD",
        taxRateBasisPoints: basisPoints,
        items,
      }).success,
    ).toBe(true);
    expect(calculateTotals(items, basisPoints).tax).toBe(525);
    expect(taxBasisPoints("")).toBe(0);
  });

  it("preserves decimal quantity steps that the line item schema accepts", () => {
    const quantity = stepInvoiceQuantity(1.14, 1);
    expect(quantity).toBe(2.14);
    expect(stepInvoiceQuantity(quantity, -1)).toBe(1.14);
    expect(
      invoiceLineItemSchema.safeParse({
        description: "Design",
        unitPriceCents: 10000,
        quantity,
      }).success,
    ).toBe(true);
  });

  it("limits the decrement button to one hundredth", () => {
    expect(stepInvoiceQuantity(1.01, -1)).toBe(0.01);
    expect(stepInvoiceQuantity(0.25, -1)).toBe(0.01);
  });
});
