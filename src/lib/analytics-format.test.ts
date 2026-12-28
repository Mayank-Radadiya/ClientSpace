import { describe, expect, it } from "vitest";
import {
  formatAggregateAxis,
  formatCurrencyAmount,
  getRevenueSeriesState,
  revenueSeriesSchema,
} from "./analytics-format";

describe("analytics amounts by currency", () => {
  it("formats currency codes and preserves zero and negatives", () => {
    expect(formatCurrencyAmount(123_450, "EUR")).toBe("EUR\u00a01,234.50");
    expect(formatCurrencyAmount(0, "USD")).toBe("USD\u00a00.00");
    expect(formatCurrencyAmount(-51, "GBP")).toBe("-GBP\u00a00.51");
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
        {
          month: "Dec 2026",
          monthKey: "2026-12",
          currency: "USD",
          amountCents: "0",
        },
      ]).success,
    ).toBe(false);
  });
});
