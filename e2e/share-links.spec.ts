import { expect, test } from "@playwright/test";

for (const [width, colorScheme] of [
  [360, "light"],
  [360, "dark"],
  [1440, "light"],
  [1440, "dark"],
] as const) {
  test(`invalid share renders privately at ${width}px in ${colorScheme} mode`, async ({
    page,
  }, testInfo) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme });

    const response = await page.goto("/share/invalid-token");

    await expect(
      page.getByRole("heading", { name: "Share link unavailable" }),
    ).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      "content",
      /noindex/,
    );
    await expect(page.locator('meta[name="referrer"]')).toHaveAttribute(
      "content",
      "no-referrer",
    );
    await expect(page.locator("html")).toHaveClass(
      new RegExp(`\\b${colorScheme}\\b`),
    );
    expect(response?.headers()["referrer-policy"]).toBe("no-referrer");
    expect(response?.headers()["cache-control"]).toMatch(/private.*no-store/);
    expect(
      await page.locator("body").evaluate((body) => body.scrollWidth),
    ).toBeLessThanOrEqual(width);
    expect(errors).toEqual([]);

    await testInfo.attach("unavailable", {
      body: await page.screenshot(),
      contentType: "image/png",
    });
  });
}

test("HEAD and speculative page requests complete without rendering the share", async ({
  request,
}) => {
  const path = "/share/invalid-token";
  const [head, prefetch, nextPrefetch] = await Promise.all([
    request.head(path),
    request.get(path, { headers: { Purpose: "prefetch" } }),
    request.get(path, {
      headers: { RSC: "1", "Next-Router-Prefetch": "1" },
    }),
  ]);

  for (const response of [head, prefetch]) {
    expect(response.status()).toBe(204);
    expect(response.headers()["referrer-policy"]).toBe("no-referrer");
    expect(response.headers()["cache-control"]).toBe("private, no-store");
    expect(await response.text()).toBe("");
  }

  expect(nextPrefetch.ok()).toBe(true);
  expect(nextPrefetch.headers()["cache-control"]).toMatch(/private.*no-store/);
  expect(await nextPrefetch.text()).not.toContain("Share link unavailable");
});
