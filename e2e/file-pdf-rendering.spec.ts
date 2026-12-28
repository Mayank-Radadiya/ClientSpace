import { expect, test } from "@playwright/test";
import { z } from "zod";

const app = process.env.DESIGN_FIXTURE_APP_URL;
const auth = process.env.DESIGN_FIXTURE_AUTH_URL;
const accountSchema = z.object({ session: z.string(), orgId: z.uuid() });
const fixtureSchema = z.object({
  ids: z.object({ project: z.uuid(), asset: z.uuid() }),
  accounts: z.object({ owner: accountSchema, client: accountSchema }),
});
const assetName = "Packaging concepts v1.pdf";

test.describe("Private PDF rendering", () => {
  test.skip(!app || !auth, "Uses the local design fixture with signed PDFs.");
  test.use({ reducedMotion: "reduce" });

  for (const account of ["owner", "client"] as const) {
    for (const width of [360, 1440]) {
      for (const theme of ["light", "dark"] as const) {
        test(`${account} renders a PDF at ${width}px in ${theme} mode`, async ({
          context,
          page,
        }, testInfo) => {
          await page.setViewportSize({ width, height: 900 });
          await page.emulateMedia({ colorScheme: theme });
          const response = await context.request.get(`${auth}/design-demo`);
          expect(response.ok()).toBe(true);
          const { accounts, ids } = fixtureSchema.parse(await response.json());
          const { session, orgId } = accounts[account];
          await context.addCookies([
            { name: "sb-127-auth-token", value: session, url: app },
            { name: "active_org_id", value: orgId, url: app },
            { name: "has_org", value: "true", url: app },
          ]);
          await context.routeWebSocket(
            (url) => url.pathname === "/realtime/v1/websocket",
            (socket) => socket.close(),
          );
          await page.addInitScript(
            (theme) => localStorage.setItem("theme", theme),
            theme,
          );

          const errors: string[] = [];
          const workerURLs: string[] = [];
          page.on("pageerror", (error) => errors.push(error.message));
          page.on("console", (message) => {
            if (
              /Content Security Policy|fake worker|API version.*Worker version/i.test(
                message.text(),
              )
            ) {
              errors.push(message.text());
            }
          });
          page.on("worker", (worker) => workerURLs.push(worker.url()));

          const filesPath = `/projects/${ids.project}/files`;
          const path =
            account === "owner"
              ? `${filesPath}/${ids.asset}`
              : `/portal${filesPath}`;
          expect((await page.goto(`${app}${path}`))?.ok()).toBe(true);
          await expect(page.locator("html")).toHaveClass(
            new RegExp(`\\b${theme}\\b`),
          );
          if (account === "client") {
            await page
              .getByText(assetName, { exact: true })
              .locator("xpath=ancestor::div[@aria-busy][1]")
              .getByRole("button", { name: "Review & annotate" })
              .click();
            await expect(
              page.getByRole("dialog", { name: assetName }),
            ).toBeVisible();
          }

          const canvas = page.locator(".react-pdf__Page canvas");
          await expect(canvas).toBeVisible();
          await expect
            .poll(() =>
              canvas.evaluate((node: HTMLCanvasElement) => {
                const pixels = node
                  .getContext("2d")
                  ?.getImageData(0, 0, node.width, node.height).data;
                return pixels?.some(
                  (value, i) =>
                    i % 4 === 0 && value < 200 && pixels[i + 3]! > 0,
                );
              }),
            )
            .toBe(true);
          expect(
            workerURLs.some((url) => url.startsWith(`${app}/_next/`)),
          ).toBe(true);
          expect(errors).toEqual([]);
          await page.screenshot({ path: testInfo.outputPath("pdf.png") });
        });
      }
    }
  }
});
