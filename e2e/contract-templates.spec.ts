import { expect, test } from "@playwright/test";

test("redirects signed-out users from contract templates to login", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  const response = await page.goto("/contracts/templates", {
    waitUntil: "domcontentloaded",
  });

  await expect(page).toHaveURL(/\/login(?:\?.*)?$/);
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("textbox", { name: /email/i })).toBeVisible();
  expect(pageErrors).toEqual([]);
});
