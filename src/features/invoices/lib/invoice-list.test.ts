import { describe, expect, it } from "vitest";
import {
  customInvoiceRangeSchema,
  filterInvoicesByDate,
  formatInvoiceListCsv,
  summarizeInvoiceAmounts,
} from "./invoice-list";

describe("invoice created-date filtering", () => {
  const now = new Date(2026, 6, 8, 12);
  const invoices = [
    { id: "quarter-start", createdAt: new Date(2026, 6, 1) },
    { id: "week-start", createdAt: new Date(2026, 6, 6).toISOString() },
    { id: "last-day", createdAt: new Date(2026, 6, 12, 23, 59, 59, 999) },
    { id: "next-week", createdAt: new Date(2026, 6, 13) },
    { id: "next-month", createdAt: new Date(2026, 7, 1) },
    { id: "next-quarter", createdAt: new Date(2026, 9, 1) },
    { id: "prior-quarter", createdAt: new Date(2026, 5, 30, 23, 59, 59, 999) },
    { id: "invalid", createdAt: "invalid" },
  ];

  it("filters local calendar weeks, months and quarters with inclusive starts", () => {
    expect(
      filterInvoicesByDate(invoices, { preset: "week" }, now).map(
        ({ id }) => id,
      ),
    ).toEqual(["week-start", "last-day"]);
    expect(
      filterInvoicesByDate(invoices, { preset: "month" }, now).map(
        ({ id }) => id,
      ),
    ).toEqual(["quarter-start", "week-start", "last-day", "next-week"]);
    expect(
      filterInvoicesByDate(invoices, { preset: "quarter" }, now).map(
        ({ id }) => id,
      ),
    ).toEqual([
      "quarter-start",
      "week-start",
      "last-day",
      "next-week",
      "next-month",
    ]);
    expect(filterInvoicesByDate(invoices, { preset: "all" }, now)).toBe(
      invoices,
    );
  });

  it("includes the entire last day of a custom range and validates its dates", () => {
    const range = { from: "2026-07-06", to: "2026-07-12" };
    expect(customInvoiceRangeSchema.safeParse(range).success).toBe(true);
    expect(
      filterInvoicesByDate(invoices, { preset: "custom", ...range }, now).map(
        ({ id }) => id,
      ),
    ).toEqual(["week-start", "last-day"]);
    expect(
      customInvoiceRangeSchema.safeParse({ from: range.to, to: range.from })
        .success,
    ).toBe(false);
    expect(
      customInvoiceRangeSchema.safeParse({ from: "2026-02-30", to: range.to })
        .success,
    ).toBe(false);
  });
});

describe("invoice list CSV", () => {
  it("escapes text and formula prefixes without altering negative numeric amounts", () => {
    const csv = formatInvoiceListCsv([
      {
        number: 7,
        client: {
          id: "client",
          companyName: ' =HYPERLINK("a,b")\r\nNext',
          contactName: null,
          email: "",
        },
        dueDate: "2026-07-12",
        amountCents: -125,
        currency: "USD",
        status: "sent",
      },
      {
        number: 8,
        client: null,
        dueDate: null,
        amountCents: 230,
        currency: "EUR",
        status: "draft",
      },
    ]);

    expect(csv).toBe(
      '"Invoice Number","Client","Due Date","Amount","Currency","Status"\r\n' +
        `"INV-7","' =HYPERLINK(""a,b"")\r\nNext","2026-07-12",-1.25,"USD","sent"\r\n` +
        '"INV-8","Unknown","",2.3,"EUR","draft"',
    );
  });
});

describe("invoice currency summaries", () => {
  it("groups cents and lifecycle counts by currency without adding drafts to issued totals", () => {
    const summaries = summarizeInvoiceAmounts([
      { currency: "USD", amountCents: 2400, status: "paid" },
      { currency: "USD", amountCents: 600, status: "overdue" },
      { currency: "EUR", amountCents: 100, status: "draft" },
      { currency: "EUR", amountCents: 200, status: "sent" },
      { currency: "EUR", amountCents: 300, status: "overdue" },
      { currency: "GBP", amountCents: 400, status: "draft" },
    ]);

    expect(summaries).toMatchObject([
      {
        currency: "EUR",
        issuedCount: 2,
        paidCents: 0,
        outstandingCents: 500,
        overdueCents: 300,
        overdueCount: 1,
      },
      {
        currency: "GBP",
        issuedCount: 0,
        paidCents: 0,
        outstandingCents: 0,
        overdueCents: 0,
        overdueCount: 0,
      },
      {
        currency: "USD",
        issuedCount: 2,
        paidCents: 2400,
        outstandingCents: 600,
        overdueCents: 600,
        overdueCount: 1,
      },
    ]);
    expect(summarizeInvoiceAmounts([])).toEqual([]);
  });
});
