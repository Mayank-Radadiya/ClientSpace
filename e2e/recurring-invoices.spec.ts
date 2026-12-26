import { expect, test } from "@playwright/test";

test("/invoices/recurring redirects signed-out users to login", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  const response = await page.goto("/invoices/recurring", {
    waitUntil: "domcontentloaded",
  });

  await expect(page).toHaveURL(/\/login(?:\?.*)?$/);
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("textbox", { name: /email/i })).toBeVisible();
  expect(errors).toEqual([]);
});
