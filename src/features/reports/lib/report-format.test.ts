import { describe, expect, it } from "vitest";
import {
  escapeCsvField,
  formatCsv,
  formatReportAmount,
  partitionInvoicesByCurrency,
} from "./report-format";

describe("partitionInvoicesByCurrency", () => {
  it("keeps each total, count, and average within its currency", () => {
    const sent = { currency: "EUR", status: "sent", amountCents: 100 };
    const late = { currency: "EUR", status: "overdue", amountCents: 500 };
    const paidEuro = { currency: "EUR", status: "paid", amountCents: 401 };
    const paidDollar = { currency: "USD", status: "paid", amountCents: 3450 };
    const groups = partitionInvoicesByCurrency([
      paidDollar,
      sent,
      paidEuro,
      { currency: "EUR", status: "draft", amountCents: 9000 },
      late,
      { currency: "GBP", status: "draft", amountCents: 1000 },
    ]);

    expect(groups).toEqual([
      {
        currency: "EUR",
        paid: [paidEuro],
        outstanding: [sent, late],
        paidCents: 401,
        outstandingCents: 600,
        overdueCents: 500,
        issuedCount: 3,
        overdueCount: 1,
        averageIssuedCents: 334,
      },
      {
        currency: "GBP",
        paid: [],
        outstanding: [],
        paidCents: 0,
        outstandingCents: 0,
        overdueCents: 0,
        issuedCount: 0,
        overdueCount: 0,
        averageIssuedCents: null,
      },
      {
        currency: "USD",
        paid: [paidDollar],
        outstanding: [],
        paidCents: 3450,
        outstandingCents: 0,
        overdueCents: 0,
        issuedCount: 1,
        overdueCount: 0,
        averageIssuedCents: 3450,
      },
    ]);
  });

  it("distinguishes a loaded zero-value invoice from an empty dataset", () => {
    expect(partitionInvoicesByCurrency([])).toEqual([]);
    expect(
      partitionInvoicesByCurrency([
        { currency: "CAD", status: "paid", amountCents: 0 },
      ])[0],
    ).toMatchObject({
      currency: "CAD",
      issuedCount: 1,
      paidCents: 0,
      averageIssuedCents: 0,
    });
  });
});

describe("formatReportAmount", () => {
  it("displays a currency code even for currencies with the same symbol", () => {
    expect(formatReportAmount(1299, "CAD")).toBe("CAD\u00a012.99");
    expect(formatReportAmount(1299, "AUD")).toBe("AUD\u00a012.99");
    expect(formatReportAmount(0, "EUR")).toBe("EUR\u00a00.00");
    expect(formatReportAmount(-100, "GBP")).toBe("-GBP\u00a01.00");
  });
});

describe("CSV export", () => {
  it("doubles quotes, preserves commas and embedded newlines, and uses CRLF between records", () => {
    expect(
      formatCsv([
        ["Client", "Notes"],
        ['Agency, "Studio"', "first\r\nsecond"],
        ["Müller", ""],
      ]),
    ).toBe(
      '"Client","Notes"\r\n"Agency, ""Studio""","first\r\nsecond"\r\n"Müller",""',
    );
  });

  it.each([
    "=1+2",
    "+1+2",
    "-1+2",
    "@SUM(A1)",
    '  =SUM("A1")',
    "\t=1",
    "\rtext",
    "\ntext",
    "\tAcme",
    "\u00a0-2",
  ])(
    "neutralizes a spreadsheet formula or leading control character in %j",
    (field) => {
      expect(escapeCsvField(field)).toBe(
        "\"'" + field.replaceAll('"', '""') + '"',
      );
    },
  );

  it("preserves formula characters that occur inside safe, quoted fields", () => {
    expect(escapeCsvField('Vendor "A" + Vendor B')).toBe(
      '"Vendor ""A"" + Vendor B"',
    );
    expect(escapeCsvField('safe",=1')).toBe('"safe"",=1"');
    expect(escapeCsvField("123.45")).toBe('"123.45"');
  });

  it("leaves the empty CSV and empty field distinct", () => {
    expect(formatCsv([])).toBe("");
    expect(formatCsv([[""]])).toBe('""');
  });
});
