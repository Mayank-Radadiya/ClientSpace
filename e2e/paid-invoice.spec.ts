import { expect, test } from "@playwright/test";
import { z } from "zod";

const port = Number(process.env.PLAYWRIGHT_PORT ?? 3100);
const fixture = z.object({
  session: z.string(),
  orgId: z.uuid(),
  paidInvoiceId: z.uuid(),
});

for (const width of [360, 1440]) {
  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`Paid invoice at ${width}px in ${colorScheme} mode`, () => {
      test.skip(
        process.env.REQUIRE_ISOLATION_DB !== "1",
        "Uses the disposable PostgreSQL 18 fixture.",
      );
      test.use({
        baseURL: `http://127.0.0.1:${port + 1}`,
        viewport: { width, height: 900 },
        colorScheme,
      });
      test("shows the read-only notice to an admin and links back to the invoice", async ({
        page,
        context,
        request,
        baseURL,
      }, testInfo) => {
        const response = await request.get(
          `http://127.0.0.1:${port + 2}/session/admin`,
        );
        expect(response.ok()).toBe(true);
        const { session, orgId, paidInvoiceId } = fixture.parse(
          await response.json(),
        );
        await context.addCookies([
          { name: "sb-127-auth-token", value: session, url: baseURL },
          { name: "active_org_id", value: orgId, url: baseURL },
          { name: "has_org", value: "true", url: baseURL },
        ]);
        const errors: string[] = [];
        page.on("pageerror", (error) => errors.push(error.message));
        expect((await page.goto(`/invoices/${paidInvoiceId}/edit`))?.ok()).toBe(
          true,
        );
        await expect(
          page.getByRole("heading", { name: "Paid invoices cannot be edited" }),
        ).toBeVisible();
        await expect(
          page.getByText("Create a new invoice or draft adjustment instead."),
        ).toBeVisible();
        await expect(page.locator("form")).toHaveCount(0);
        const back = page.getByRole("link", { name: "Back to invoice" });
        await expect(back).toHaveAttribute(
          "href",
          `/invoices/${paidInvoiceId}`,
        );
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(width);
        expect(errors).toEqual([]);
        await page.screenshot({
          path: testInfo.outputPath(`paid-invoice-${width}-${colorScheme}.png`),
          style: "nextjs-portal { display: none; }",
        });
      });
    });
  }
}
