import { describe, expect, it } from "vitest";
import { sumByCurrency } from "./currency";

describe("sumByCurrency", () => {
  it("adds integer cents independently for each invoice currency", () => {
    expect(
      sumByCurrency([
        { currency: "USD", amountCents: 101 },
        { currency: "EUR", amountCents: 2501 },
        { currency: "USD", amountCents: 99 },
        { currency: "CAD", amountCents: 0 },
        { currency: "EUR", amountCents: 301 },
      ]),
    ).toEqual([
      { currency: "CAD", cents: 0 },
      { currency: "EUR", cents: 2802 },
      { currency: "USD", cents: 200 },
    ]);
  });

  it("returns no currency when there are no invoices", () => {
    expect(sumByCurrency([])).toEqual([]);
  });
});
