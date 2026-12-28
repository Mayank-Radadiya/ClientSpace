import { expect, test } from "@playwright/test";

const portalRoutes = [
  "/portal",
  "/portal/documents",
  "/portal/invoices",
  "/portal/settings",
  "/portal/update-password",
  "/portal/messages",
];

for (const path of portalRoutes) {
  test(`signed-out visit to ${path} redirects to sign in`, async ({ page }) => {
    const response = await page.goto(path);

    expect(response?.ok()).toBe(true);
    await expect(page).toHaveURL(`/login?next=${encodeURIComponent(path)}`);
    await expect(
      page.getByRole("heading", { name: "Welcome back" }),
    ).toBeVisible();
  });
}
