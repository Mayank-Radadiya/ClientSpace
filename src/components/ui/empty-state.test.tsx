import Link from "next/link";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { EmptyState } from "./empty-state";

it("provides guidance and preserves the next action as a link", () => {
  const html = renderToStaticMarkup(
    <EmptyState
      title="No invoices yet"
      description="Create an invoice to bill your client."
      action={<Link href="/invoices/new">Create invoice</Link>}
    />,
  );

  expect(html).toMatch(/<h2[^>]*>No invoices yet<\/h2>/);
  expect(html).toContain("Create an invoice to bill your client.");
  expect(html).toContain('<a href="/invoices/new">Create invoice</a>');
});
