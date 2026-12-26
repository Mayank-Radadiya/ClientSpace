import { expect, test } from "@playwright/test";
import { z } from "zod";

const port = Number(process.env.PLAYWRIGHT_PORT ?? 3100);
const fixture = z.object({ session: z.string(), orgId: z.uuid() });

for (const width of [360, 1440]) {
  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`Disconnected billing at ${width}px in ${colorScheme} mode`, () => {
      test.skip(
        process.env.REQUIRE_ISOLATION_DB !== "1",
        "Uses the disposable PostgreSQL 18 fixture.",
      );
      test.use({
        baseURL: `http://127.0.0.1:${port + 1}`,
        viewport: { width, height: 900 },
        colorScheme,
      });

      test("does not present an unconnected workspace as live", async ({
        page,
        context,
        request,
        baseURL,
      }, testInfo) => {
        const response = await request.get(
          `http://127.0.0.1:${port + 2}/session/admin`,
        );
        expect(response.ok()).toBe(true);
        const { session, orgId } = fixture.parse(await response.json());
        await context.addCookies([
          { name: "sb-127-auth-token", value: session, url: baseURL },
          { name: "active_org_id", value: orgId, url: baseURL },
          { name: "has_org", value: "true", url: baseURL },
        ]);
        const errors: string[] = [];
        page.on("pageerror", (error) => errors.push(error.message));
        expect((await page.goto("/settings/billing"))?.ok()).toBe(true);
        await expect(
          page.getByRole("heading", { name: "Billing & Payments" }),
        ).toBeVisible();
        await expect(
          page.getByRole("button", { name: "Connect Stripe" }),
        ).toBeVisible();
        await expect(
          page.getByRole("button", { name: "Manage payouts" }),
        ).toHaveCount(0);
        await expect(page.getByText("Live", { exact: true })).toHaveCount(0);
        await expect(page.getByText(/Account acct_/)).toHaveCount(0);
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(width);
        expect(errors).toEqual([]);
        await page.screenshot({
          path: testInfo.outputPath(`billing-${width}-${colorScheme}.png`),
          style: "nextjs-portal { display: none; }",
        });
      });
    });
  }
}
