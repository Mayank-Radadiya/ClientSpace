import { expect, test } from "@playwright/test";

for (const width of [360, 1440]) {
  for (const path of ["/messages", "/portal/messages"]) {
    test(`${path} guards signed-out visitors at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));

      const response = await page.goto(path);
      expect(response?.status()).toBe(200);
      await expect(page).toHaveURL(/\/login(?:\?.*)?$/);
      if (path.startsWith("/portal")) {
        expect(new URL(page.url()).searchParams.get("next")).toBe(path);
      }
      await expect(
        page.getByRole("heading", { name: "Welcome back" }),
      ).toBeVisible();
      await expect(
        page.getByRole("textbox", { name: "Email address" }),
      ).toBeVisible();
      expect(
        await page.locator("html").evaluate((html) => html.scrollWidth),
      ).toBeLessThanOrEqual(width);
      expect(errors).toEqual([]);
    });
  }
}
