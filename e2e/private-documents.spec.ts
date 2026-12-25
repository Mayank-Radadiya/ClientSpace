import { expect, test } from "@playwright/test";

test("private PDFs require an authenticated request", async ({ request }) => {
  const id = "10000000-0000-4000-8000-000000000001";
  for (const type of ["contracts", "invoices"]) {
    for (const headers of [undefined, { "x-org-id": id }]) {
      const result = await request.get(`/api/${type}/${id}/pdf`, {
        headers,
        maxRedirects: 0,
      });
      expect(result.status()).toBe(401);
      expect(result.headers()["cache-control"]).toBe("private, no-store");
    }
  }
});
