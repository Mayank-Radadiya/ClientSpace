import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

test("redirects signed-out users from contract templates to login", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  const response = await page.goto("/contracts/templates", {
    waitUntil: "domcontentloaded",
  });

  await expect(page).toHaveURL(/\/login(?:\?.*)?$/);
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("textbox", { name: /email/i })).toBeVisible();
  expect(pageErrors).toEqual([]);
});

// The optional local PG18 fixture supplies an isolated owner session for these tests.
const fixturePath = process.env.CONTRACT_TEMPLATE_FIXTURE_SESSION;
if (fixturePath) {
  const fixture: {
    cookie: string;
    orgId: string;
    clientId: string;
    projectId: string;
    screenshots: string;
  } = JSON.parse(readFileSync(fixturePath, "utf8"));

  test.describe("authenticated contract library", () => {
    let errors: string[];

    test.beforeEach(async ({ page, baseURL }) => {
      if (!baseURL) throw new Error("The fixture needs an app base URL.");
      errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (entry) => {
        if (entry.type() === "error") errors.push(entry.text());
      });
      await page.context().addCookies([
        { name: "sb-127-auth-token", value: fixture.cookie, url: baseURL },
        { name: "active_org_id", value: fixture.orgId, url: baseURL },
        { name: "has_org", value: "true", url: baseURL },
      ]);
    });
    test.afterEach(() => expect(errors).toEqual([]));

    async function openTemplate(page: Page) {
      await page.goto("/contracts/templates");
      await expect(
        page.getByRole("heading", { name: "Design services agreement" }),
      ).toBeVisible();
    }

    async function chooseRecords(page: Page) {
      await page
        .getByLabel("Client", { exact: true })
        .selectOption(fixture.clientId);
      await page
        .getByLabel("Project", { exact: true })
        .selectOption(fixture.projectId);
      await page.getByLabel("Currency (optional)").selectOption("USD");
    }

    for (const width of [360, 1440]) {
      for (const colorScheme of ["light", "dark"] as const) {
        test.describe(`${width}px ${colorScheme}`, () => {
          test.use({ viewport: { width, height: 1000 }, colorScheme });

          test("previews merged data and navigates to the clause library", async ({
            page,
          }) => {
            await openTemplate(page);
            await expect(page.getByText("Variables to review")).toBeVisible();
            await expect(
              page.getByRole("button", { name: "Use template" }),
            ).toBeDisabled();
            await chooseRecords(page);
            await page.getByLabel("Total (optional)").fill("2500.00");
            await expect(page.getByText("Fee: USD 2,500.00.")).toBeVisible();
            await expect(page.getByText("Variables to review")).toHaveCount(0);
            await expect(page.locator("html")).toHaveClass(
              new RegExp(colorScheme),
            );
            expect(
              await page.locator("body").evaluate((body) => body.scrollWidth),
            ).toBeLessThanOrEqual(width);
            await page.screenshot({
              path: `${fixture.screenshots}/templates-${width}-${colorScheme}.png`,
              fullPage: true,
            });

            await page
              .getByRole("tab", { name: "Templates", exact: true })
              .focus();
            await page.keyboard.press("ArrowRight");
            await expect(
              page.getByRole("tab", { name: "Clause library" }),
            ).toBeFocused();
            await page.keyboard.press("Enter");
            await expect(
              page.getByRole("heading", { name: "Payment terms" }),
            ).toBeVisible();
            await page.screenshot({
              path: `${fixture.screenshots}/clauses-${width}-${colorScheme}.png`,
              fullPage: true,
            });
          });
        });
      }
    }

    test("keeps edits made while a clause loads and renders the new body", async ({
      page,
    }) => {
      await openTemplate(page);
      const clauseRequest = (url: URL) =>
        url.pathname.startsWith("/api/trpc/contractTemplates.getClause");
      let release = () => {};
      const held = new Promise<void>((resolve) => (release = resolve));
      await page.route(clauseRequest, async (route) => {
        await held;
        await route.continue();
      });
      try {
        await page.getByRole("button", { name: "New template" }).click();
        const title = page.getByLabel("Name", { exact: true });
        const detail = page.getByLabel("Description (optional)");
        const body = page.getByLabel("Body (HTML)");
        await body.fill("<p>Original</p>");
        await page
          .getByLabel("Reusable clause")
          .selectOption({ label: "Fees · Payment terms" });
        const request = page.waitForRequest((request) =>
          clauseRequest(new URL(request.url())),
        );
        await page.getByRole("button", { name: "Insert clause" }).click();
        await request;
        await title.fill("Updated agreement");
        await detail.fill("Updated description");
        await body.fill("<p>Updated body for {{client.company}}</p>");
        const save = page.getByRole("button", { name: "Save template" });
        await expect(save).toBeDisabled();
        await save.evaluate((button) =>
          button.closest("form")?.requestSubmit(),
        );
        await expect(save).toBeDisabled();
        release();

        await expect(save).toBeEnabled();
        await expect(body).toHaveValue(
          "<p>Updated body for {{client.company}}</p>\n<p>Invoices are due within thirty days.</p>\n",
        );
        await expect(title).toHaveValue("Updated agreement");
        await expect(detail).toHaveValue("Updated description");
        await page
          .getByLabel("Client", { exact: true })
          .selectOption(fixture.clientId);
        await expect(
          page.getByText("Updated body for Northstar Studio"),
        ).toBeVisible();
        await expect(
          page.getByText("Invoices are due within thirty days.", {
            exact: true,
          }),
        ).toBeVisible();
        await page.screenshot({
          path: `${fixture.screenshots}/live-merge.png`,
          fullPage: true,
        });
        await save.click();
        await expect(
          page.getByRole("heading", { name: "Updated agreement" }),
        ).toBeVisible();
        await expect(
          page.getByText("Invoices are due within thirty days.", {
            exact: true,
          }),
        ).toBeVisible();
      } finally {
        release();
      }
    });

    test("creates a draft only after the preview matches the current total and currency", async ({
      page,
    }) => {
      await page.clock.install();
      await openTemplate(page);
      await chooseRecords(page);
      const total = page.getByLabel("Total (optional)");
      const useTemplate = page.getByRole("button", { name: "Use template" });
      await total.fill("2500.00");
      await expect(page.getByText("Fee: USD 2,500.00.")).toBeVisible();
      await expect(useTemplate).toBeEnabled();

      await page.clock.pauseAt(new Date(Date.now() + 1000));
      try {
        await total.fill("2600.00");
        expect(await useTemplate.isDisabled()).toBe(true);
        expect(await page.getByText("Fee: USD 2,500.00.").isVisible()).toBe(
          true,
        );
      } finally {
        await page.clock.resume();
      }
      await expect(page.getByText("Fee: USD 2,600.00.")).toBeVisible();
      await expect(useTemplate).toBeEnabled();

      const previewRequest = (url: URL) =>
        url.pathname.startsWith("/api/trpc/contractTemplates.preview");
      let release = () => {};
      const held = new Promise<void>((resolve) => (release = resolve));
      await page.route(previewRequest, async (route) => {
        await held;
        await route.continue();
      });
      try {
        await page.getByLabel("Currency (optional)").selectOption("EUR");
        await expect(useTemplate).toBeDisabled();
        await expect(
          page.getByRole("status", { name: "Loading preview" }),
        ).toBeVisible();
      } finally {
        release();
      }
      await expect(page.getByText("Fee: EUR 2,600.00.")).toBeVisible();
      await useTemplate.click();
      await expect(page).toHaveURL(/\/contracts\/[a-f0-9-]{36}$/);
      await expect(
        page.getByText("Design services agreement", { exact: true }).first(),
      ).toBeVisible();
      await expect(page.getByText("Fee: EUR 2,600.00.")).toBeVisible();
      await expect(
        page
          .getByRole("list", { name: "Contract lifecycle" })
          .locator('[aria-current="step"] [data-step-label]'),
      ).toHaveText("Draft");
      await page.screenshot({
        path: `${fixture.screenshots}/draft.png`,
        fullPage: true,
      });
    });
  });
}
