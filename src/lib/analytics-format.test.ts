import { describe, expect, it } from "vitest";
import {
  formatAggregateAxis,
  formatInvoiceAggregate,
  getRevenueSeriesState,
  revenueSeriesSchema,
} from "./analytics-format";

describe("unconverted analytics amounts", () => {
  it("formats cents without a currency symbol and preserves zero and negatives", () => {
    expect(formatInvoiceAggregate(123_450)).toBe("1,234.50");
    expect(formatInvoiceAggregate(0)).toBe("0.00");
    expect(formatInvoiceAggregate(-51)).toBe("-0.51");
    expect(formatAggregateAxis(-1_200_000)).toBe("-12K");
    expect(formatAggregateAxis(1)).toBe("0.01");
  });

  it("distinguishes empty results, loaded zeroes, and nonzero monthly values", () => {
    expect(getRevenueSeriesState([])).toBe("empty");
    expect(
      getRevenueSeriesState([{ amountCents: 0 }, { amountCents: 0 }]),
    ).toBe("zero");
    expect(
      getRevenueSeriesState([{ amountCents: 50 }, { amountCents: -50 }]),
    ).toBe("values");
  });

  it("rejects missing data and malformed amounts rather than interpreting them as zero", () => {
    expect(revenueSeriesSchema.safeParse(undefined).success).toBe(false);
    expect(
      revenueSeriesSchema.safeParse([
        { month: "Dec 2026", monthKey: "2026-12", amountCents: "0" },
      ]).success,
    ).toBe(false);
  });
});
