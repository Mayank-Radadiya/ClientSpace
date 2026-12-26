import { expect, test } from "@playwright/test";

// The portable authenticated flow belongs in the Phase 6 CI/E2E fixture harness.
for (const path of ["/projects/templates", "/portal/onboarding"]) {
  test(`signed-out visit to ${path} redirects to sign in`, async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    const response = await page.goto(path);

    expect(response?.ok()).toBe(true);
    const login = path.startsWith("/portal")
      ? `/login?next=${encodeURIComponent(path)}`
      : /\/login(?:\?.*)?$/;
    await expect(page).toHaveURL(login);
    await expect(
      page.getByRole("heading", { name: "Welcome back" }),
    ).toBeVisible();
    expect(pageErrors).toEqual([]);
  });
}
