import { expect, test } from "@playwright/test";

test("/projects redirects signed-out users to login", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  const response = await page.goto("/projects", {
    waitUntil: "domcontentloaded",
  });

  await expect(page).toHaveURL(/\/login(?:\?.*)?$/);
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("textbox", { name: /email/i })).toBeVisible();
  await expect(page.locator('input[type="password"]')).toBeVisible();
  expect(pageErrors).toEqual([]);
});
