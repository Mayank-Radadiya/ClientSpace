import { expect, test } from "@playwright/test";
import { z } from "zod";

const port = Number(process.env.PLAYWRIGHT_PORT ?? 3100);
const workspaceUrl = `http://127.0.0.1:${port + 1}`;
const project = "/projects/10000000-0000-4000-8000-000000000106";
const clientId = "10000000-0000-4000-8000-000000000105";

test.describe("Workspace editors", () => {
  test.skip(
    process.env.REQUIRE_ISOLATION_DB !== "1",
    "Uses the disposable PostgreSQL fixture.",
  );
  test.use({ baseURL: workspaceUrl });
  test.beforeEach(async ({ context, request }) => {
    const response = await request.get(
      `http://127.0.0.1:${port + 2}/session/admin`,
    );
    expect(response.ok()).toBe(true);
    const { session, orgId } = z
      .object({ session: z.string(), orgId: z.uuid() })
      .parse(await response.json());
    await context.addCookies([
      { name: "sb-127-auth-token", value: session, url: workspaceUrl },
      { name: "active_org_id", value: orgId, url: workspaceUrl },
      { name: "has_org", value: "true", url: workspaceUrl },
    ]);
  });

  test("keeps a draft edited immediately before Back or sidebar navigation", async ({
    page,
    context,
  }) => {
    test.setTimeout(90_000);
    const response = await context.request.post("/api/trpc/contracts.create", {
      data: {
        json: {
          clientId,
          title: "Navigation regression",
          bodyHtml: "<p>Original terms</p>",
        },
      },
    });
    expect(response.ok()).toBe(true);
    const payload = z
      .object({
        result: z.object({
          data: z.object({ json: z.object({ id: z.uuid() }) }),
        }),
      })
      .parse(await response.json());
    const path = `/contracts/${payload.result.data.json.id}`;
    await page.goto(path);
    const editor = page.getByRole("textbox", { name: "Contract body" });
    await expect(editor).toContainText("Original terms");
    await editor.fill("Saved on Back");
    await page.getByRole("button", { name: "Contracts", exact: true }).click();
    await expect(page).toHaveURL("/contracts");
    await page
      .getByRole("link", { name: /Navigation regression/ })
      .first()
      .click();
    await expect(editor).toContainText("Saved on Back");
    await editor.fill("Saved on sidebar exit");
    await page.getByRole("link", { name: "Projects", exact: true }).click();
    await expect(page).toHaveURL("/projects");
    await page.goto(path);
    await expect(editor).toContainText("Saved on sidebar exit");
  });

  for (const width of [360, 1440]) {
    for (const colorScheme of ["light", "dark"] as const) {
      test(`opens saved notes and uses arrow keys to move a milestone at ${width}px in ${colorScheme}`, async ({
        page,
      }, testInfo) => {
        test.setTimeout(90_000);
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
        const errors: string[] = [];
        page.on("pageerror", (error) => errors.push(error.message));
        await page.goto(project);
        await page
          .getByRole("button", { name: "Click to reveal team notes" })
          .click();
        await expect(
          page.getByRole("textbox", { name: "Internal team notes" }),
        ).toHaveValue("Org A");
        await testInfo.attach("team-notes", {
          body: await page.screenshot(),
          contentType: "image/png",
        });

        const tile = page.getByRole("button", {
          name: "Open milestone details for Org A",
        });
        await tile.press("Enter");
        const group = page.getByRole("radiogroup", {
          name: "Milestone status",
        });
        const current = group.locator("input:checked");
        const currentLane = await current.inputValue();
        await page
          .getByRole("textbox", { name: "Milestone title" })
          .press("Tab");
        await expect(current).toBeFocused();
        await current.press("ArrowRight");
        const newLane = await current.inputValue();
        expect(newLane).not.toBe(currentLane);
        await testInfo.attach("milestone-status", {
          body: await page.screenshot(),
          contentType: "image/png",
        });
        await page.getByRole("button", { name: "Save changes" }).click();
        await expect(group).toBeHidden();
        await tile.press("Enter");
        await expect(group.locator("input:checked")).toHaveValue(newLane);
        expect(errors).toEqual([]);
      });
    }
  }
});
