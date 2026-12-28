import { expect, test } from "@playwright/test";
import { z } from "zod";

const port = Number(process.env.PLAYWRIGHT_PORT ?? 3100);
const sessionFixture = z.object({ session: z.string(), orgId: z.uuid() });

for (const width of [360, 1440]) {
  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`Notification preferences at ${width}px in ${colorScheme} mode`, () => {
      test.skip(
        process.env.REQUIRE_ISOLATION_DB !== "1",
        "Uses the disposable PostgreSQL workspace fixture.",
      );
      test.use({
        baseURL: `http://127.0.0.1:${port + 1}`,
        viewport: { width, height: 900 },
        colorScheme,
      });

      test("keeps failed edits visible and saves them with retry", async ({
        page,
        context,
        request,
        baseURL,
      }, testInfo) => {
        const response = await request.get(
          `http://127.0.0.1:${port + 2}/session/admin`,
        );
        expect(response.ok()).toBe(true);
        const { session, orgId } = sessionFixture.parse(await response.json());
        await context.addCookies([
          { name: "sb-127-auth-token", value: session, url: baseURL },
          { name: "active_org_id", value: orgId, url: baseURL },
          { name: "has_org", value: "true", url: baseURL },
        ]);

        const errors: string[] = [];
        page.on("pageerror", (error) => errors.push(error.message));
        await page.goto("/settings/notifications");
        const email = page.getByRole("checkbox", {
          name: "Invoice paid via email",
        });
        const slack = page.getByRole("checkbox", {
          name: "Invoice paid via slack",
        });
        await expect(email).toBeVisible();
        const emailWasOn = await email.isChecked();
        const slackWasOn = await slack.isChecked();

        await page.route(
          "**/api/trpc/notifications.patchPreferences*",
          (route) => route.abort(),
          { times: 1 },
        );
        await email.press("Space");
        await slack.press("Space");
        await expect(
          page.getByText("Couldn’t save preferences."),
        ).toBeVisible();
        await expect(email).toBeChecked({ checked: !emailWasOn });
        await expect(slack).toBeChecked({ checked: !slackWasOn });
        await page.screenshot({
          path: testInfo.outputPath("notification-preferences-save-error.png"),
          style: "nextjs-portal { display: none; }",
        });

        await page.getByRole("button", { name: "Retry", exact: true }).click();
        await expect(page.getByText(/^Saved /)).toBeVisible();
        await page.reload();
        await expect(email).toBeChecked({ checked: !emailWasOn });
        await expect(slack).toBeChecked({ checked: !slackWasOn });
        expect(errors).toEqual([]);
      });
    });
  }
}
