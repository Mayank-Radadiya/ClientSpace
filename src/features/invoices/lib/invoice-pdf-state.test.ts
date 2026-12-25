import { describe, expect, it } from "vitest";
import { getInvoicePdfState } from "./invoice-pdf-state";

describe("invoice PDF download", () => {
  it.each(["sent", "paid", "overdue"] as const)(
    "unlocks a ready PDF for %s invoices",
    (status) => {
      expect(getInvoicePdfState(status, "ready")).toBe("ready");
    },
  );

  it.each(["pending", "generating"])(
    "shows preparation feedback while the PDF is %s",
    (pdfStatus) => {
      expect(getInvoicePdfState("sent", pdfStatus)).toBe("preparing");
    },
  );

  it("keeps the download hidden for drafts and unavailable after a failure", () => {
    expect(getInvoicePdfState("draft", "ready")).toBe("hidden");
    expect(getInvoicePdfState(undefined, "ready")).toBe("hidden");
    expect(getInvoicePdfState("sent", "failed")).toBe("failed");
    expect(getInvoicePdfState("sent", null)).toBe("unavailable");
    expect(getInvoicePdfState("sent", "unknown")).toBe("unavailable");
  });
});
