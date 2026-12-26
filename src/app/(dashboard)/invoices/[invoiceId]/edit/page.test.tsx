import { beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import Page from "./page";

const mocks = vi.hoisted(() => ({ invoice: vi.fn() }));
vi.mock("@/lib/trpc/init", () => ({
  createTRPCContext: async () => ({
    orgId: "org",
    userId: "owner",
    role: "owner",
  }),
}));
vi.mock("@/features/invoices/server/queries", () => ({
  getInvoiceDetail: mocks.invoice,
}));
vi.mock("@/db/createDrizzleClient", () => ({ withRLS: async () => [] }));
vi.mock("./InvoiceEditClient", () => ({
  InvoiceEditClient: () => {
    throw new Error("Paid invoice must not render an edit form");
  },
}));

beforeEach(() =>
  mocks.invoice.mockResolvedValue({
    id: "invoice",
    status: "paid",
    lineItems: [],
  }),
);

it("shows a read-only notice and detail link for paid invoices", async () => {
  const html = renderToStaticMarkup(
    await Page({ params: Promise.resolve({ invoiceId: "invoice" }) }),
  );
  expect(html).toContain("Paid invoices cannot be edited");
  expect(html).toContain('href="/invoices/invoice"');
  expect(html).not.toContain("<form");
});
