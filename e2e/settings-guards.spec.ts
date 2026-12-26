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

test("an invalid signing link shows the unavailable state", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  const response = await page.goto("/sign/invalid-token/success");

  expect(response?.status()).toBe(200);
  await expect(
    page.getByRole("heading", { name: "Signing link unavailable" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Document signed" }),
  ).toHaveCount(0);
  await expect(page.locator('meta[name="referrer"]')).toHaveAttribute(
    "content",
    "no-referrer",
  );
  expect(pageErrors).toEqual([]);
});

test("the public fallback page links to the app and serves the preview image", async ({
  page,
}) => {
  await page.goto("/domain-not-found");

  await expect(
    page.getByRole("heading", { name: "This portal is unavailable" }),
  ).toBeVisible();
  const homeLink = page.getByRole("link", { name: "Return to homepage" });
  await expect(homeLink).toHaveAttribute("href", /^https?:\/\/[^/]+$/);

  const preview = await page.request.get("/og-image.png");
  expect(preview.ok()).toBe(true);
  expect(preview.headers()["content-type"]).toBe("image/png");
});
