import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  expect,
  test,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
import { z } from "zod";

const app = process.env.DESIGN_FIXTURE_APP_URL;
const auth = process.env.DESIGN_FIXTURE_AUTH_URL;
const shots = process.env.STEP_2A_SHOTS;
const accountsSchema = z.object({
  accounts: z.object({
    owner: z.object({ session: z.string(), orgId: z.uuid() }),
    empty: z.object({ session: z.string(), orgId: z.uuid() }),
    client: z.object({ session: z.string(), orgId: z.uuid() }),
  }),
});

async function signIn(
  context: BrowserContext,
  accountName: "owner" | "empty" | "client",
) {
  const response = await context.request.get(`${auth}/design-demo`);
  expect(response.ok()).toBe(true);
  const { orgId, session } = accountsSchema.parse(await response.json())
    .accounts[accountName];
  await context.routeWebSocket("**/realtime/v1/websocket?*", (socket) =>
    socket.close(),
  );
  await context.addCookies([
    { name: "sb-127-auth-token", value: session, url: app },
    { name: "active_org_id", value: orgId, url: app },
    { name: "has_org", value: "true", url: app },
  ]);
}

async function open(page: Page, route: string) {
  expect((await page.goto(`${app}${route}`))?.ok()).toBe(true);
  // Keep the Next development launcher outside the fixture captures.
  await page.addStyleTag({ content: "nextjs-portal { display: none; }" });
}

test.describe("Dashboard and invoice list design fixture", () => {
  test.skip(!app || !auth, "Uses the local Phase 0 design fixture.");
  test.use({ reducedMotion: "reduce" });

  test("keeps wide invoice rows inside the tablet portal", async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await signIn(context, "client");

    for (const route of ["/portal", "/portal/invoices"]) {
      await open(page, route);
      const table = page.getByRole("table", { name: "Invoices", exact: true });
      await expect(table).toBeVisible();
      expect(
        await table.evaluate((element) => {
          const scroller = element.parentElement!;
          return scroller.scrollWidth > scroller.clientWidth;
        }),
      ).toBe(true);
      expect(
        await page.evaluate(() => {
          const root = document.documentElement;
          return root.scrollWidth - root.clientWidth;
        }),
      ).toBe(0);
    }
  });

  for (const route of ["dashboard", "invoices"] as const) {
    for (const account of ["owner", "empty"] as const) {
      test(`${route} ${account} fits the viewport in both themes`, async ({
        page,
        context,
      }) => {
        test.setTimeout(120_000);
        await signIn(context, account);
        const browserErrors: string[] = [];
        page.on("pageerror", (error) => browserErrors.push(error.message));
        page.on("console", (message) => {
          if (message.type() === "error" || /hydrat/i.test(message.text()))
            browserErrors.push(message.text());
        });

        await page.addInitScript(() => {
          localStorage.setItem(
            "theme",
            matchMedia("(prefers-color-scheme: dark)").matches
              ? "dark"
              : "light",
          );
        });
        for (const width of [390, 768, 1440, 360]) {
          for (const theme of ["light", "dark"] as const) {
            await page.setViewportSize({ width, height: 900 });
            await page.emulateMedia({ colorScheme: theme });
            await open(page, `/${route}`);
            await expect(page.locator("html")).toHaveClass(
              new RegExp(`\\b${theme}\\b`),
            );
            if (route === "dashboard") {
              await expect(
                page.getByRole("heading", { name: /welcome back/i }),
              ).toBeVisible();
              await expect(
                page.getByText("Paid invoice amount", { exact: true }),
              ).toBeVisible();
              await expect(
                page.getByRole("heading", { name: "Recent activity" }),
              ).toBeVisible();
              if (account === "owner") {
                await expect(
                  page.locator(".recharts-bar-rectangle path"),
                ).toBeVisible();
                await expect(
                  page.getByText("High risk", { exact: true }),
                ).toBeVisible();
                await expect(
                  page.getByText("Medium risk", { exact: true }),
                ).toBeVisible();
              } else {
                await expect(
                  page.getByText("No projects yet", { exact: true }),
                ).toBeVisible();
                await expect(
                  page.getByText("No recent activity."),
                ).toBeVisible();
                await expect(
                  page.getByRole("link", { name: "New project" }),
                ).toHaveCount(1);
                await expect(
                  page.getByRole("link", { name: "Add client" }),
                ).toHaveCount(1);
                await expect(
                  page.getByRole("link", { name: "Create invoice" }),
                ).toHaveCount(0);
              }
            } else {
              await expect(
                page.getByRole("heading", { name: "Invoices", exact: true }),
              ).toBeVisible();
              if (account === "owner") {
                await expect(
                  page
                    .getByText("#1004", { exact: true })
                    .filter({ visible: true }),
                ).toBeVisible();
                await expect(
                  page
                    .getByText("Overdue", { exact: true })
                    .filter({ visible: true })
                    .first(),
                ).toBeVisible();
                await expect(
                  page
                    .getByRole("link", { name: "Juniper Spring Collection" })
                    .first(),
                ).toBeVisible();
                if (width >= 768) {
                  const container = page
                    .getByRole("table", { name: "Invoices" })
                    .locator("..");
                  expect(
                    await container.evaluate(
                      (element) => element.scrollWidth - element.clientWidth,
                    ),
                  ).toBeLessThanOrEqual(1);
                }
              } else {
                const status = page.getByRole("group", {
                  name: "Invoice status",
                });
                const draft = status.getByRole("button", { name: "Draft 0" });
                await draft.click();
                await expect(draft).toHaveAttribute("aria-pressed", "true");
                await status.getByRole("button", { name: "All 0" }).click();
                await expect(
                  page.getByRole("heading", { name: "No invoices yet" }),
                ).toBeVisible();
              }
            }
            await page.evaluate(() => document.fonts.ready);
            const overflow = await page.evaluate(
              () => document.documentElement.scrollWidth - innerWidth,
            );
            expect(
              overflow,
              `${route} at ${width}px in ${theme}`,
            ).toBeLessThanOrEqual(0);
            if (shots) {
              await page.evaluate(() => {
                window.scrollTo({ top: 0, behavior: "instant" });
              });
              await expect
                .poll(() => page.evaluate(() => window.scrollY))
                .toBe(0);
              await mkdir(shots, { recursive: true });
              await page.screenshot({
                path: join(shots, `${route}-${account}-${width}-${theme}.png`),
                fullPage: true,
                animations: "disabled",
                caret: "initial",
              });
            }
          }
        }
        expect(browserErrors).toEqual([]);
      });
    }
  }

  test("filters invoices by status and display number, then clears the empty state", async ({
    page,
    context,
  }) => {
    await signIn(context, "owner");
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, "/invoices");
    const status = page.getByRole("group", { name: "Invoice status" });
    await expect(status.getByRole("button", { name: "All 4" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await status.getByRole("button", { name: "Overdue 1" }).click();
    const table = page.getByRole("table", { name: "Invoices" });
    await expect(table.getByRole("row")).toHaveCount(2);
    await expect(table.getByRole("row").last()).toContainText("#1004");
    await page
      .getByRole("searchbox", { name: "Search invoices" })
      .fill("no matching invoice");
    await expect(
      page.getByRole("heading", { name: "No matching invoices" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Export CSV" }),
    ).toBeDisabled();
    await page.getByRole("button", { name: "Clear filters" }).click();
    await expect(table.getByRole("row")).toHaveCount(5);
    await page
      .getByRole("searchbox", { name: "Search invoices" })
      .fill("#1004");
    await expect(table.getByRole("row")).toHaveCount(2);
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export CSV" }).click();
    const csv = await readFile(await (await download).path(), "utf8");
    expect(csv).toContain("1004");
    expect(csv).not.toContain("1003");
    expect(csv.trim().split("\n")).toHaveLength(2);
    await table
      .getByRole("button", { name: "Open actions for INV-1004" })
      .click();
    await expect(
      page.getByRole("menuitem", { name: "Duplicate invoice" }),
    ).toBeVisible();
  });

  test("invoice row and bulk deletion require confirmation and a paid conflict preserves every row", async ({
    page,
    context,
  }) => {
    await signIn(context, "owner");
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, "/invoices");
    const dialog = page.getByRole("alertdialog");
    await page
      .getByRole("button", { name: "Open actions for INV-1004" })
      .click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await expect(dialog).toContainText("INV-1004");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
    const table = page.getByRole("table", { name: "Invoices" });
    await expect(table.getByRole("row")).toHaveCount(5);
    await page.getByRole("checkbox", { name: "Select all invoices" }).click();
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(dialog).toContainText("INV-1002");
    await dialog.getByRole("button", { name: "Delete permanently" }).click();
    await expect(dialog.getByRole("alert")).toContainText("Paid invoices");
    await page.reload();
    await expect(table.getByRole("row")).toHaveCount(5);
  });

  test("invoice bulk export creates one ZIP and reports unavailable files", async ({
    page,
    context,
  }) => {
    await signIn(context, "owner");
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, "/invoices");
    await page.getByRole("checkbox", { name: "Select all invoices" }).click();
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download ZIP" }).click();
    expect((await download).suggestedFilename()).toBe("invoices.zip");
    await expect(page.getByText(/Prepared a ZIP/)).toContainText("INV-1003");
    await page.setViewportSize({ width: 390, height: 900 });
    await expect(page.getByRole("link", { name: /Download PDF/ })).toHaveCount(
      1,
    );
    await expect(page.getByText("Preparing PDF…").first()).toBeVisible();
  });

  test.describe("Touch controls", () => {
    test.use({ hasTouch: true, viewport: { width: 390, height: 900 } });

    async function expectTouchTarget(target: Locator) {
      await expect(target).toBeVisible();
      await expect
        .poll(async () => (await target.boundingBox())?.width ?? 0)
        .toBeGreaterThanOrEqual(44);
      await expect
        .poll(async () => (await target.boundingBox())?.height ?? 0)
        .toBeGreaterThanOrEqual(44);
    }

    for (const width of [390, 768]) {
      test(`fits 44 px dashboard and invoice controls at ${width} px`, async ({
        page,
        context,
      }) => {
        await signIn(context, "owner");
        await page.setViewportSize({ width, height: 900 });
        await open(page, "/dashboard");
        await expectTouchTarget(
          page.getByRole("link", { name: "All projects" }),
        );
        await expectTouchTarget(
          page.getByRole("button", { name: "Project health warnings" }),
        );

        await expectTouchTarget(
          page.getByRole("link", { name: "Retail Lookbook", exact: true }),
        );
        await expectTouchTarget(
          page
            .getByRole("alert")
            .filter({ hasText: "High risk" })
            .getByRole("link", { name: "Packaging Proofs", exact: true }),
        );

        await open(page, "/invoices");
        await expectTouchTarget(page.getByRole("link", { name: "Recurring" }));
        await expectTouchTarget(
          page.getByRole("link", { name: "New invoice" }),
        );
        await expectTouchTarget(
          page.getByRole("button", { name: "Export CSV" }),
        );

        await expectTouchTarget(
          page.getByRole("searchbox", { name: "Search invoices" }),
        );
        await expectTouchTarget(
          page
            .getByRole("link", {
              name: "Juniper Spring Collection",
              exact: true,
            })
            .first(),
        );

        await page
          .getByRole("button", { name: "Created date: All dates" })
          .click();
        await page.getByRole("menuitem", { name: /custom/i }).click();
        await expectTouchTarget(
          page.getByLabel("Created from", { exact: true }),
        );
        await expectTouchTarget(
          page.getByLabel("Created through", { exact: true }),
        );
        await page.getByRole("button", { name: "Cancel", exact: true }).click();

        if (width === 390) {
          await expectTouchTarget(
            page.getByRole("link", { name: "#1004", exact: true }),
          );
          await expectTouchTarget(
            page.getByRole("button", { name: /Mark as sent.*Invoice/i }),
          );
          await expectTouchTarget(
            page.getByRole("button", { name: "Duplicate invoice" }).first(),
          );
        } else {
          const table = page.getByRole("table", { name: "Invoices" });
          for (const name of [
            "Sort by Invoice",
            "Sort by Due",
            "Sort by Amount",
            "Preview invoice INV-1004",
            "Copy INV-1004",
            "Open actions for INV-1004",
            "Mark paid INV-1004",
          ]) {
            await expectTouchTarget(
              table.getByRole("button", { name, exact: true }),
            );
          }
          expect(
            await table
              .locator("..")
              .evaluate((element) => element.scrollWidth - element.clientWidth),
          ).toBeLessThanOrEqual(1);
        }

        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - innerWidth,
          ),
        ).toBeLessThanOrEqual(0);
        if (shots) {
          await page.screenshot({
            path: join(shots, `invoices-owner-${width}-touch.png`),
            fullPage: true,
            caret: "initial",
          });
        }
      });
    }

    test("collapses recorded warnings and persists a dismissal through reload", async ({
      page,
      context,
    }) => {
      await signIn(context, "owner");
      await open(page, "/dashboard");
      const toggle = page.getByRole("button", {
        name: "Project health warnings",
      });
      const highRisk = page.getByRole("alert").filter({ hasText: "High risk" });
      await expect(highRisk).toBeVisible();
      await expect(toggle).toHaveCSS("min-height", "44px");
      await toggle.click();
      await expect(highRisk).toBeHidden();
      await toggle.click();
      await expect(highRisk).toBeVisible();
      const dismiss = highRisk.getByRole("button", {
        name: "Dismiss health warning for 24 hours",
      });
      await expect(dismiss).toHaveCSS("width", "44px");
      await expect(dismiss).toHaveCSS("height", "44px");
      await dismiss.click();
      await page.reload();
      await expect(
        page.getByText("Medium risk", { exact: true }),
      ).toBeVisible();
      await expect(highRisk).toBeHidden();
      const remaining = page.getByRole("button", {
        name: "Dismiss health warning for 24 hours",
      });
      await expect(remaining).toHaveCount(1);
      await remaining.click();
      await expect(
        page
          .getByRole("status", { name: "" })
          .filter({ hasText: "Warnings dismissed" }),
      ).toBeVisible();
      await expect(toggle).toHaveCount(0);
      await page.reload();
      await expect(
        page.getByText("Warnings dismissed", { exact: true }),
      ).toBeVisible();
      await expect(remaining).toHaveCount(0);
      await expect(toggle).toHaveCount(0);
      if (shots) {
        await page.addStyleTag({ content: "nextjs-portal { display: none; }" });
        await page.screenshot({
          path: join(shots, "dashboard-owner-390-warnings-dismissed.png"),
          fullPage: true,
          caret: "initial",
        });
      }
    });
  });
});
