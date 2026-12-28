import { expect, test } from "@playwright/test";

test.describe("Smoke routes", () => {
  test("home page renders ClientSpace landing", async ({ page }) => {
    const pageErrors: string[] = [];
    const policyDiagnostics: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    page.on("console", (message) => {
      if (/permissions-policy/i.test(message.text())) {
        policyDiagnostics.push(message.text());
      }
    });

    const response = await page.goto("/", { waitUntil: "domcontentloaded" });
    expect(response?.status()).toBeLessThan(400);
    expect(response?.headers()["permissions-policy"]).toBe(
      "camera=(), microphone=(), geolocation=()",
    );
    const policy = response?.headers()["content-security-policy"] ?? "";
    expect(policy).toContain("object-src 'none'");
    expect(policy).toContain("form-action 'self'");
    expect(policy).not.toContain("'unsafe-eval'");
    await expect(page.locator("body")).toContainText(/ClientSpace/i);
    expect(policyDiagnostics).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("login page renders email and password fields", async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    const response = await page.goto("/login", {
      waitUntil: "domcontentloaded",
    });
    expect(response?.status()).toBeLessThan(400);
    await expect(page.getByRole("textbox", { name: /email/i })).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();
    expect(pageErrors).toEqual([]);
  });
});
