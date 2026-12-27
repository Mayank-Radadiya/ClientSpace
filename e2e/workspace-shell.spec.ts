import { expect, test } from "@playwright/test";
import { z } from "zod";

const port = Number(process.env.PLAYWRIGHT_PORT ?? 3100);

test.describe("Workspace navigation", () => {
  test.skip(
    process.env.REQUIRE_ISOLATION_DB !== "1",
    "Uses the disposable PostgreSQL fixture.",
  );
  test.use({
    baseURL: `http://127.0.0.1:${port + 1}`,
    viewport: { width: 1440, height: 900 },
  });

  test("keeps the account and page search available with the rail collapsed", async ({
    page,
    context,
    request,
    baseURL,
  }) => {
    const response = await request.get(
      `http://127.0.0.1:${port + 2}/session/admin`,
    );
    expect(response.ok()).toBe(true);
    const { session, orgId } = z
      .object({ session: z.string().min(1), orgId: z.uuid() })
      .parse(await response.json());
    await context.addCookies([
      { name: "sb-127-auth-token", value: session, url: baseURL },
      { name: "active_org_id", value: orgId, url: baseURL },
      { name: "has_org", value: "true", url: baseURL },
    ]);
    expect((await page.goto("/settings/billing"))?.ok()).toBe(true);
    // The fixture runs Next in development with its launcher over the rail footer.
    await page.addStyleTag({ content: "nextjs-portal { display: none; }" });
    const sidebar = page.locator("#workspace-navigation");
    await expect(sidebar).toHaveCSS("width", "240px");
    await expect(sidebar).toHaveCSS("transition-property", "width");
    await expect(sidebar).toHaveCSS("transition-duration", "0.2s");
    await expect(
      page.getByRole("button", { name: "Switch theme" }),
    ).toBeEnabled();
    const activeIcon = sidebar.locator('[aria-current="page"] svg');
    await expect(activeIcon).toBeVisible();
    const iconX = () =>
      activeIcon.evaluate((icon) => icon.getBoundingClientRect().x);
    const expandedX = await iconX();
    for (const name of ["Overview", "Workspace", "Billing", "Settings"]) {
      await expect(sidebar.getByRole("navigation", { name })).toBeVisible();
    }
    await page.getByRole("button", { name: "Collapse sidebar" }).click();
    await expect(sidebar).toHaveCSS("width", "64px");
    await expect(activeIcon).toBeVisible();
    expect(await iconX()).toBe(expandedX);
    await expect(
      sidebar.getByRole("link", { name: "Settings" }),
    ).toHaveAttribute("aria-current", "page");
    await page.getByRole("button", { name: "Account menu" }).click();
    await expect(
      page.getByRole("menuitem", { name: "Sign out" }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Search pages" }).click();
    const search = page.getByRole("dialog", { name: "Search pages" });
    await expect(search).toHaveCount(1);
    const input = search.getByRole("combobox");
    await input.fill("no such page");
    await expect(search.getByText("No results found.")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(search).toHaveCount(0);
    await page.keyboard.press("Control+k");
    await input.fill("Invoices");
    await expect(
      search.getByRole("option", { name: "Invoices" }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(sidebar).toHaveCSS("transition-duration", "0s");
    await page.getByRole("button", { name: "Expand sidebar" }).click();
    await expect(sidebar).toHaveCSS("width", "240px");
  });
});
