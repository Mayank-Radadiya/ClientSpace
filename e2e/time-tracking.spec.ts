import { expect, test } from "@playwright/test";

test("/time redirects signed-out users to login", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  const response = await page.goto("/time", { waitUntil: "domcontentloaded" });

  await expect(page).toHaveURL(/\/login(?:\?.*)?$/);
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("textbox", { name: /email/i })).toBeVisible();
  expect(pageErrors).toEqual([]);
});
