import { expect, test } from "@playwright/test";

const paths = [
  "/invoices",
  "/invoices/create",
  "/invoices/10000000-0000-4000-8000-000000000001/edit",
  "/settings/billing",
  "/settings/billing/connect/refresh",
  "/settings/billing/connect/callback",
];

for (const path of paths) {
  test(`${path} redirects signed-out users to login`, async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    const response = await page.goto(path, { waitUntil: "domcontentloaded" });

    await expect(page).toHaveURL(/\/login(?:\?.*)?$/);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("textbox", { name: /email/i })).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();
    expect(pageErrors).toEqual([]);
  });
}
