import { expect, test } from "@playwright/test";

for (const colorScheme of ["light", "dark"] as const) {
  for (const width of [360, 1440]) {
    for (const path of ["/digests", "/portal/digests"]) {
      test(`${path} guards signed-out visitors at ${width}px in ${colorScheme} mode`, async ({
        page,
      }, testInfo) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme });
        const errors: string[] = [];
        page.on("pageerror", (error) => errors.push(error.message));
        page.on("console", (message) => {
          if (message.type() === "error") errors.push(message.text());
        });

        const response = await page.goto(path);
        expect(response?.status()).toBe(200);
        await expect(page).toHaveURL(/\/login(?:\?.*)?$/);
        if (path.startsWith("/portal")) {
          expect(new URL(page.url()).searchParams.get("next")).toBe(path);
        }
        await expect(
          page.getByRole("heading", { name: "Welcome back" }),
        ).toBeVisible();
        expect(
          await page.locator("html").evaluate((html) => html.scrollWidth),
        ).toBeLessThanOrEqual(width);
        await testInfo.attach("signed-out viewport", {
          body: await page.screenshot(),
          contentType: "image/png",
        });
        expect(errors).toEqual([]);
      });
    }
  }
}
