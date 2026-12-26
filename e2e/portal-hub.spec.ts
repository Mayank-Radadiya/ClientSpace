import { expect, test } from "@playwright/test";

for (const path of ["/portal", "/portal/timeline"]) {
  test(`signed-out visit to ${path} redirects to sign in with a return URL`, async ({
    page,
  }) => {
    const response = await page.goto(path);
    expect(response?.ok()).toBe(true);
    await expect(page).toHaveURL(`/login?next=${encodeURIComponent(path)}`);
    await expect(
      page.getByRole("heading", { name: "Welcome back" }),
    ).toBeVisible();
  });
}
