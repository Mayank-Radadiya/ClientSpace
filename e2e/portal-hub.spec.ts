import { expect, test } from "@playwright/test";
import { z } from "zod";

const port = Number(process.env.PLAYWRIGHT_PORT ?? 3100);
const fixtureSession = z.object({
  session: z.string().min(1),
  orgId: z.uuid(),
});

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

for (const width of [360, 1440]) {
  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`Authenticated portal at ${width}px in ${colorScheme} mode`, () => {
      test.skip(
        process.env.REQUIRE_ISOLATION_DB !== "1",
        "The authenticated portal uses the disposable PostgreSQL 18 fixture.",
      );
      test.use({
        baseURL: `http://127.0.0.1:${port + 1}`,
        viewport: { width, height: 900 },
        colorScheme,
      });

      test("shows the invoice lifecycle without horizontal overflow", async ({
        context,
        page,
        request,
        baseURL,
      }) => {
        const response = await request.get(
          `http://127.0.0.1:${port + 2}/session`,
        );
        expect(response.ok()).toBe(true);
        const { session, orgId } = fixtureSession.parse(await response.json());
        await context.addCookies([
          { name: "sb-127-auth-token", value: session, url: baseURL },
          { name: "active_org_id", value: orgId, url: baseURL },
          { name: "has_org", value: "true", url: baseURL },
        ]);
        const errors: string[] = [];
        page.on("pageerror", (error) => errors.push(error.message));
        await page.goto(
          "/portal/invoices/10000000-0000-4000-8000-000000000113",
        );
        const rail = page.getByRole("list", { name: "Invoice lifecycle" });
        await expect(rail).toBeVisible();
        await expect(rail.locator('[aria-current="step"]')).toContainText(
          "Sent",
        );
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(width);
        expect(errors).toEqual([]);
      });

      test("keeps the brand, navigation and sign-out controls clear", async ({
        context,
        page,
        request,
        baseURL,
      }, testInfo) => {
        const response = await request.get(
          `http://127.0.0.1:${port + 2}/session`,
        );
        expect(response.ok()).toBe(true);
        const { session, orgId } = fixtureSession.parse(await response.json());
        await context.addCookies([
          { name: "sb-127-auth-token", value: session, url: baseURL },
          { name: "active_org_id", value: orgId, url: baseURL },
          { name: "has_org", value: "true", url: baseURL },
        ]);

        const portal = await page.goto("/portal");
        expect(portal?.ok()).toBe(true);
        const html = await portal!.text();
        expect(html.match(/<link\b[^>]*\brel="icon"[^>]*>/gi)).toHaveLength(1);
        await expect(page.locator('link[rel="icon"]')).toHaveCount(1);
        await expect(page).toHaveURL(/\/portal$/);
        await expect(page.locator("html")).toHaveClass(
          new RegExp(`\\b${colorScheme}\\b`),
        );
        const brand = page
          .getByRole("banner")
          .getByText("Northwind Creative Studio and Production Partners");
        const signOut = page.getByRole("button", { name: "Sign out" });
        await expect(brand).toBeVisible();
        await expect(signOut).toBeVisible();
        const brandBox = (await brand.boundingBox())!;
        const signOutBox = (await signOut.boundingBox())!;
        expect(brandBox.x + brandBox.width).toBeLessThanOrEqual(signOutBox.x);

        const menu = page.getByRole("button", { name: "Open menu" });
        if (width === 360) {
          await expect(menu).toBeVisible();
          const menuBox = (await menu.boundingBox())!;
          expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(brandBox.x);

          await signOut.focus();
          await page.keyboard.press("Tab");
          await expect(menu.and(page.locator(":focus-visible"))).toBeFocused();
          await expect(menu).toHaveCSS("outline-style", "solid");
          await page.keyboard.press("Enter");
          const close = page.getByRole("button", { name: "Close menu" });
          await expect(close).toHaveAttribute("aria-expanded", "true");
          const dashboard = page.getByRole("link", {
            name: "Dashboard",
            exact: true,
          });
          await expect(dashboard).toBeVisible();
          const title = page.getByRole("dialog").getByRole("heading", {
            name: "Northwind Creative Studio and Production Partners",
          });
          await expect(title).toBeVisible();
          expect(
            await title.evaluate(
              (node) => node.scrollWidth <= node.clientWidth,
            ),
          ).toBe(true);
          await page.keyboard.press("Tab");
          await expect(dashboard).toBeFocused();
          await page.keyboard.press("Shift+Tab");
          await expect(close).toBeFocused();
          await page.keyboard.press("Space");
          await expect(menu).toHaveAttribute("aria-expanded", "false");
          await menu.click();
          await close.click();
          await expect(dashboard).toBeHidden();
        } else {
          await expect(menu).toBeHidden();
          await expect(
            page.getByRole("link", { name: "Dashboard", exact: true }),
          ).toBeVisible();
        }

        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(width);
        await page.screenshot({
          path: testInfo.outputPath(`portal-${width}-${colorScheme}.png`),
          style: "nextjs-portal { display: none; }",
        });
      });
    });
  }
}
