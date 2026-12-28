import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ClientProjectCard } from "../components/ClientProjectCard";
import { describe, expect, it } from "vitest";
import { formatPortalDate, isPastPortalDate } from "./calendar";
import { isActiveProject } from "./project-status";
import { getInvoiceBreakdown, formatTaxRate } from "./invoice-breakdown";
import { getPortalPdfState } from "./invoice-pdf";
import { isPaymentReturn, paymentReturnUrl } from "./payment-return";

describe("portal display contracts", () => {
  it("preserves the hub's active status definition in the project filter", () => {
    const statuses = [
      "not_started",
      "in_progress",
      "review",
      "completed",
      "on_hold",
      "archived",
    ];
    expect(statuses.filter(isActiveProject)).toEqual([
      "not_started",
      "in_progress",
      "review",
      "on_hold",
    ]);
  });

  it("formats stored dates consistently and waits until the next UTC calendar day", () => {
    const now = new Date("2026-12-28T23:45:00Z");
    expect(formatPortalDate("2026-12-28")).toBe("Dec 28, 2026");
    expect(formatPortalDate(new Date("2026-12-28T00:00:00Z"), "long")).toBe(
      "December 28, 2026",
    );
    expect(isPastPortalDate("2026-12-28", now)).toBe(false);
    expect(isPastPortalDate("2026-12-27", now)).toBe(true);
  });

  it("keeps a due-today project current on the hub card", () => {
    const markup = renderToStaticMarkup(
      createElement(ClientProjectCard, {
        today: "2026-12-28",
        project: {
          id: "project",
          name: "Proofing",
          status: "review",
          deadline: "2026-12-28",
          milestones: [],
        },
      }),
    );
    expect(markup).toContain("Dec 28, 2026");
    expect(markup).not.toContain("Overdue");
  });

  it("rounds line quantities before tax and preserves the stored legacy amount", () => {
    expect(
      getInvoiceBreakdown(10550, 550, [
        { quantity: "2.5", unitPriceCents: 4000 },
      ]),
    ).toEqual({ subtotal: 10000, tax: 550, adjustment: 0 });
    expect(
      getInvoiceBreakdown(11001, 1000, [
        { quantity: "1", unitPriceCents: 10000 },
      ]),
    ).toEqual({ subtotal: 10000, tax: 1000, adjustment: 1 });
    expect(getInvoiceBreakdown(11000, 1000, [])).toEqual({
      subtotal: 10000,
      tax: 1000,
      adjustment: 0,
    });
    expect(formatTaxRate(550)).toBe("5.5%");
    expect(formatTaxRate(555)).toBe("5.55%");
  });

  it("shows a download only for ready PDFs and distinguishes generation failures", () => {
    expect(getPortalPdfState("pending", null)).toBe("preparing");
    expect(getPortalPdfState("generating", null)).toBe("preparing");
    expect(getPortalPdfState("failed", "/old.pdf")).toBe("failed");
    expect(getPortalPdfState("ready", "/api/invoices/example/pdf")).toBe(
      "download",
    );
  });

  it("returns to the current origin and treats provider success only as settling", () => {
    expect(paymentReturnUrl("https://portal.agency.example", "invoice")).toBe(
      "https://portal.agency.example/portal/invoices/invoice?payment=return",
    );
    expect(isPaymentReturn("return", "pi_current", "pi_current")).toBe(true);
    expect(isPaymentReturn("success", "pi_current", "pi_other")).toBe(false);
    expect(isPaymentReturn(undefined, "pi_current", "pi_current")).toBe(false);
  });
});

it.each(["#777777", "#2563eb", "#067", "oklch(0.6 0.36 220)"])(
  "keeps the displayed %s button pair at AA for either theme",
  async (accent) => {
    const { getBrandActionContrast } = await import("./brand-contrast");
    const pair = getBrandActionContrast(accent);
    expect(pair?.ratio).toBeGreaterThanOrEqual(4.5);
    expect(pair?.ink).toMatch(/^#(?:ffffff|000000)$/);
  },
);
