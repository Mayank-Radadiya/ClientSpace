import { expect, test } from "@playwright/test";
import { z } from "zod";

const port = Number(process.env.PLAYWRIGHT_PORT ?? 3100);
const authURL = `http://127.0.0.1:${port + 2}`;
const sessionSchema = z.object({ session: z.string(), orgId: z.uuid() });

test.describe("Workspace dashboard, messages and contacts", () => {
  test.skip(
    process.env.REQUIRE_ISOLATION_DB !== "1",
    "Requires the disposable workspace fixture.",
  );
  test.use({ baseURL: `http://127.0.0.1:${port + 1}` });

  test.beforeEach(async ({ context, request, baseURL }) => {
    const response = await request.get(`${authURL}/session/admin`);
    expect(response.ok()).toBe(true);
    const { session, orgId } = sessionSchema.parse(await response.json());
    await context.addCookies([
      { name: "sb-127-auth-token", value: session, url: baseURL },
      { name: "active_org_id", value: orgId, url: baseURL },
      { name: "has_org", value: "true", url: baseURL },
    ]);
  });

  for (const width of [360, 768, 1440]) {
    for (const colorScheme of ["light", "dark"] as const) {
      test(`opens create forms and sizes the chart at ${width}px in ${colorScheme}`, async ({
        page,
      }, testInfo) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
        await page.addInitScript(
          (theme) => localStorage.setItem("theme", theme),
          colorScheme,
        );
        const errors: string[] = [];
        page.on("pageerror", (error) => errors.push(error.message));
        page.on("console", (message) => {
          if (/of chart should be greater than 0/i.test(message.text()))
            errors.push(message.text());
        });

        await page.goto("/dashboard");
        await expect(
          page
            .getByRole("heading", { name: "Revenue overview" })
            .locator("..")
            .locator("..")
            .locator(".recharts-bar-rectangle path"),
        ).toBeVisible();
        const responsive = page
          .locator(".recharts-responsive-container")
          .first();
        await expect(responsive).toBeVisible();
        expect((await responsive.boundingBox())?.width).toBeGreaterThan(0);
        await page.screenshot({
          path: testInfo.outputPath(`dashboard-${width}-${colorScheme}.png`),
        });

        const addClient = page.getByRole("link", { name: "Add client" });
        await addClient.focus();
        await page.keyboard.press("Enter");
        const client = page.getByRole("dialog", { name: "Add client" });
        await expect(client).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(client).toBeHidden();
        await expect(page).toHaveURL(/\/clients$/);
        await page.reload();
        await expect(client).toBeHidden();

        await page.goto("/dashboard");
        await page.getByRole("link", { name: "New project" }).click();
        const project = page.getByRole("dialog", { name: "New project" });
        await expect(project).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(project).toBeHidden();
        await expect(page).toHaveURL(/\/projects$/);

        await page.goto("/dashboard");
        await page.getByRole("link", { name: "Create invoice" }).click();
        await expect(page).toHaveURL(/\/invoices\/create$/);
        expect(errors).toEqual([]);
      });
    }
  }

  test("keeps the mobile conversation, URL and focus synchronized with history", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/messages");
    const openNewMessage = async (subject: string) => {
      await page.getByRole("button", { name: "New message" }).click();
      const dialog = page.getByRole("dialog", { name: "New message" });
      await dialog.locator("#clients").selectOption({ index: 1 });
      await dialog.getByLabel("Subject").fill(subject);
      await dialog
        .getByLabel("Message", { exact: true })
        .fill("Planning the next review.");
      await dialog.getByRole("button", { name: "Send message" }).click();
      const heading = page.getByRole("heading", { name: subject, exact: true });
      await expect(heading).toBeVisible();
      await expect(heading).toBeFocused();
      return page.url();
    };
    const first = await openNewMessage("First review");
    const second = await openNewMessage("Second review");
    expect(first).not.toEqual(second);
    await expect(page).toHaveURL(/\/messages\?thread=[a-f0-9-]{36}$/);

    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Second review", exact: true }),
    ).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(first);
    await expect(
      page.getByRole("heading", { name: "First review", exact: true }),
    ).toBeFocused();
    await page.goForward();
    await expect(page).toHaveURL(second);
    await expect(
      page.getByRole("heading", { name: "Second review", exact: true }),
    ).toBeFocused();

    await page.getByRole("button", { name: "Back to conversations" }).click();
    await expect(page).toHaveURL(/\/messages$/);
    await expect(
      page.getByRole("searchbox", { name: "Search conversations" }),
    ).toBeFocused();
    await page.goto(
      "/messages?thread=00000000-0000-4000-8000-000000000099&view=all",
    );
    await expect(page).toHaveURL(/\/messages\?view=all$/);
    await expect(
      page.getByText("This conversation is unavailable."),
    ).toBeVisible();
  });

  test("wraps a long contact address and copies it by keyboard at 360px", async ({
    page,
    context,
  }, testInfo) => {
    await page.setViewportSize({ width: 360, height: 844 });
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/contacts");
    await page.getByRole("button", { name: "Add contact" }).click();
    const dialog = page.getByRole("dialog", { name: "Add contact" });
    const address = `${"long-name-".repeat(5)}@a-very-long-example-domain.example.com`;
    await dialog.getByLabel(/Name/).fill("Long address contact");
    await dialog.getByLabel(/Email address/).fill(address);
    await dialog.getByRole("button", { name: "Save contact" }).click();
    await expect(dialog).toBeHidden();
    const link = page.getByRole("link", { name: address });
    await expect(link).toBeVisible();
    expect(
      await link.evaluate((element) => element.getBoundingClientRect().height),
    ).toBeGreaterThan(30);
    const copy = page.getByRole("button", {
      name: "Copy email for Long address contact",
    });
    await copy.focus();
    await page.keyboard.press("Enter");
    await expect(
      page.getByText("Email copied.", { exact: true }),
    ).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      address,
    );
    await page.screenshot({ path: testInfo.outputPath("contacts-360.png") });
  });
});
