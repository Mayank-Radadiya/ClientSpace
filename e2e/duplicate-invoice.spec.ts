import { expect, test } from "@playwright/test";

const invoiceId = "10000000-0000-4000-8000-000000000113";

test("signed-out requests cannot duplicate an invoice", async ({ request }) => {
  const response = await request.post("/api/trpc/invoices.duplicateInvoice", {
    data: { json: { id: invoiceId } },
    maxRedirects: 0,
  });

  expect(response.status()).toBe(401);
  expect(await response.json()).toMatchObject({
    error: { json: { data: { code: "UNAUTHORIZED" } } },
  });
});

test("the copied draft editor requires a session", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto(`/invoices/${invoiceId}/edit`, {
    waitUntil: "domcontentloaded",
  });

  await expect(page).toHaveURL(/\/login(?:\?.*)?$/);
  await expect(page.getByRole("textbox", { name: /email/i })).toBeVisible();
  expect(errors).toEqual([]);
});
