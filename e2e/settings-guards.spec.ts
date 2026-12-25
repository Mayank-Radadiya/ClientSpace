import { expect, test } from "@playwright/test";

const paths = [
  "/settings",
  "/settings/profile",
  "/settings/business",
  "/settings/branding",
  "/settings/domain",
  "/settings/billing",
  "/settings/notifications",
  "/settings/appearance",
  "/contracts",
  "/activity",
  "/notifications",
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
