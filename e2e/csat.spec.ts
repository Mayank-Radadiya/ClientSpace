import { expect, test } from "@playwright/test";

test("shows an unavailable survey with a private response", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  const response = await page.goto("/csat/invalid-token");
  expect(response?.status()).toBe(200);
  await expect(
    page.getByRole("heading", { name: "Survey unavailable" }),
  ).toBeVisible();
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    /\bnoindex\b/,
  );
  expect(response?.headers()["referrer-policy"]).toBe("no-referrer");
  expect(response?.headers()["cache-control"]).toMatch(/\bprivate\b/);
  expect(response?.headers()["cache-control"]).toMatch(/\bno-store\b/);
  expect(pageErrors).toEqual([]);
});

test("redirects signed-out Pulse Analytics visitors to login", async ({
  page,
}) => {
  await page.goto("/analytics/pulse");
  await expect(page).toHaveURL(/\/login(?:\?.*)?$/);
  await expect(page.getByRole("textbox", { name: /email/i })).toBeVisible();
});
