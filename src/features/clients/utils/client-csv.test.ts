import { describe, expect, it } from "vitest";
import type { ClientListItem } from "../client.types";
import { formatClientCsv, getClientCsvRows } from "./client-csv";

function row(id: string, fields: Partial<ClientListItem> = {}): ClientListItem {
  return {
    id,
    companyName: id,
    contactName: null,
    email: `${id}@example.com`,
    displayStatus: "active",
    dbStatus: "active",
    invitedAt: null,
    activeProjectCount: 0,
    outstandingByCurrency: [],
    revenueByCurrency: [],
    pendingInvite: false,
    lastActivityAt: null,
    ...fields,
  };
}

describe("client CSV", () => {
  const header =
    '"Company","Contact","Email","Status","Projects","Outstanding (USD)"';

  it("escapes commas, quotes and newlines, and neutralizes spreadsheet formulas", () => {
    const csv = formatClientCsv([
      row("acme", {
        companyName: 'Acme, "Inc."\r\nWest',
        contactName: "\t=1+1",
        activeProjectCount: 2,
        outstandingByCurrency: [{ currency: "USD", amountCents: 12345 }],
      }),
      row("beta", { companyName: " +sum(1,2)", contactName: "@office" }),
    ]);

    expect(csv).toBe(
      [
        header,
        `"Acme, ""Inc.""\r\nWest","'\t=1+1","acme@example.com","active",2,123.45`,
        `"' +sum(1,2)","'@office","beta@example.com","active",0,0`,
      ].join("\r\n"),
    );
  });

  it("writes separate numeric columns for currencies across all exported customers", () => {
    const csv = formatClientCsv([
      row("acme", {
        outstandingByCurrency: [
          { currency: "USD", amountCents: 12000 },
          { currency: "EUR", amountCents: 5000 },
        ],
      }),
      row("beta", {
        outstandingByCurrency: [{ currency: "EUR", amountCents: 500 }],
      }),
    ]);
    expect(csv).toBe(
      [
        '"Company","Contact","Email","Status","Projects","Outstanding (EUR)","Outstanding (USD)"',
        '"acme","","acme@example.com","active",0,50,120',
        '"beta","","beta@example.com","active",0,5,0',
      ].join("\r\n"),
    );
  });

  it("exports the whole filtered result set when nothing is selected", () => {
    const all = [row("visible"), row("filtered-out"), row("past-first-page")];
    const filtered = [all[0]!, all[2]!];
    const csv = formatClientCsv(
      getClientCsvRows(all, filtered, new Set()).exportRows,
    );

    expect(csv).toContain("visible@example.com");
    expect(csv).toContain("past-first-page@example.com");
    expect(csv).not.toContain("filtered-out@example.com");
  });

  it("exports only checked rows, including selections outside the current filter", () => {
    const all = [row("visible"), row("checked")];
    const csv = formatClientCsv(
      getClientCsvRows(all, all.slice(0, 1), new Set(["gone", "checked"]))
        .exportRows,
    );

    expect(csv).toContain("checked@example.com");
    expect(csv).not.toContain("visible@example.com");
  });

  it("falls back to filtered results when the refreshed list has no selected clients", () => {
    const all = [row("visible"), row("filtered-out")];
    const { selectedClients, exportRows } = getClientCsvRows(
      all,
      all.slice(0, 1),
      new Set(["gone"]),
    );

    expect(selectedClients).toEqual([]);
    expect(exportRows).toEqual(all.slice(0, 1));
  });

  it("does not produce a header-only file when no export rows are available", () => {
    const all = [row("visible")];

    expect(
      formatClientCsv(getClientCsvRows(all, [], new Set(["gone"])).exportRows),
    ).toBeNull();
  });
});
