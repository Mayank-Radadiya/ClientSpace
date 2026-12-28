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

      test("shows responsive invoice rows and opens the selected record", async ({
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
        // The loopback auth fixture doesn't implement Supabase Realtime.
        await context.routeWebSocket(
          (url) => url.pathname === "/realtime/v1/websocket",
          (socket) => socket.close(),
        );
        await context.addCookies([
          { name: "sb-127-auth-token", value: session, url: baseURL },
          { name: "active_org_id", value: orgId, url: baseURL },
          { name: "has_org", value: "true", url: baseURL },
        ]);
        const mobile = width < 640;
        const viewportWidth = mobile ? 390 : width;
        await page.setViewportSize({ width: viewportWidth, height: 900 });
        const errors: string[] = [];
        page.on("pageerror", (error) => errors.push(error.message));
        page.on("console", (message) => {
          if (message.type() === "error" || /hydrat/i.test(message.text())) {
            errors.push(message.text());
          }
        });

        expect((await page.goto("/portal/invoices"))?.ok()).toBe(true);
        const main = page.getByRole("main");
        const table = main.getByRole("table", { name: "Invoices" });
        const cards = main.getByRole("list", { name: "Invoices" });
        const records = mobile ? cards : table;
        await expect(records).toBeVisible();
        await expect(mobile ? table : cards).toBeHidden();

        const invoice = records.getByRole("link", { name: "INV-1002" });
        const record = invoice.locator(
          mobile ? "xpath=ancestor::li" : "xpath=ancestor::tr",
        );
        await expect(record.getByText("Paid", { exact: true })).toBeVisible();
        await expect(record.getByText("$12.00", { exact: true })).toBeVisible();
        await expect(
          record.getByRole("button", {
            name: "Refresh PDF status for invoice 1002",
          }),
        ).toBeVisible();
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(viewportWidth);

        const detail = await invoice.getAttribute("href");
        expect(detail).toMatch(/^\/portal\/invoices\//);
        const amount = (await record
          .getByText("$12.00", { exact: true })
          .boundingBox())!;
        await page.mouse.click(
          amount.x + amount.width / 2,
          amount.y + amount.height / 2,
        );
        await expect(page).toHaveURL(detail!);
        expect(errors).toEqual([]);
      });

      test("shows client activity, active projects, and a preview fallback", async ({
        context,
        page,
        request,
        baseURL,
      }, testInfo) => {
        const response = await request.get(
          `http://127.0.0.1:${port + 2}/session`,
        );
        const { session, orgId } = fixtureSession.parse(await response.json());
        await context.addCookies([
          { name: "sb-127-auth-token", value: session, url: baseURL },
          { name: "active_org_id", value: orgId, url: baseURL },
          { name: "has_org", value: "true", url: baseURL },
        ]);
        const errors: string[] = [];
        page.on("pageerror", (error) => errors.push(error.message));
        await page.goto("/portal");
        await expect(
          page.getByText("Project created", { exact: true }),
        ).toBeVisible();

        await page.goto("/portal/projects");
        await page.getByRole("button", { name: "Active", exact: true }).click();
        await expect(page.getByRole("link", { name: /Org A/ })).toBeVisible();

        await page.goto(
          "/portal/projects/10000000-0000-4000-8000-000000000106/files",
        );
        await expect(
          page.getByRole("heading", { name: "Project files" }),
        ).toBeVisible();
        await expect(
          page.getByRole("button", { name: "Retry preview" }),
        ).toBeVisible();
        await expect(
          page.getByRole("button", { name: "Download" }),
        ).toBeVisible();
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(width);
        expect(errors).toEqual([]);
        await page.screenshot({
          path: testInfo.outputPath(`portal-files-${width}-${colorScheme}.png`),
          style: "nextjs-portal { display: none; }",
        });
      });

      test("opens the branded password form from portal settings", async ({
        context,
        page,
        request,
        baseURL,
      }) => {
        const response = await request.get(
          `http://127.0.0.1:${port + 2}/session`,
        );
        const { session, orgId } = fixtureSession.parse(await response.json());
        await context.addCookies([
          { name: "sb-127-auth-token", value: session, url: baseURL },
          { name: "active_org_id", value: orgId, url: baseURL },
          { name: "has_org", value: "true", url: baseURL },
        ]);
        await page.goto("/portal/settings");
        await page
          .getByRole("button", { name: "Password", exact: true })
          .click();
        await page.getByRole("link", { name: "Change password" }).click();
        await expect(page).toHaveURL("/portal/update-password");
        await expect(
          page.getByRole("heading", { name: "Update password" }),
        ).toBeVisible();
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
