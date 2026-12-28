import { createHmac, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { z } from "zod";
import { DEFAULT_APP_ORIGIN } from "../src/lib/app-url";

const port = Number(process.env.PLAYWRIGHT_PORT ?? 3100);
const fixtureOrigin = `http://127.0.0.1:${port + 2}`;
const sessionFixture = z.object({ session: z.string(), orgId: z.uuid() });
const deliveryFixture = z.object({
  url: z.url(),
  hasLocalLink: z.boolean(),
  tokenSaved: z.boolean(),
});
const deliveriesFixture = z.tuple([deliveryFixture, deliveryFixture]);

for (const width of [360, 1440]) {
  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`Client invitations at ${width}px in ${colorScheme} mode`, () => {
      test.skip(
        process.env.REQUIRE_ISOLATION_DB !== "1",
        "Uses the disposable PostgreSQL and Resend fixtures.",
      );
      test.use({
        baseURL: `http://127.0.0.1:${port + 1}`,
        viewport: { width, height: 900 },
        colorScheme,
      });

      test("resends after a temporary content rejection with a public link and a saved token", async ({
        page,
        context,
        request,
        baseURL,
      }, testInfo) => {
        const admin = await request.get(`${fixtureOrigin}/session/admin`);
        expect(admin.ok()).toBe(true);
        const { session, orgId } = sessionFixture.parse(await admin.json());
        await context.addCookies([
          { name: "sb-127-auth-token", value: session, url: baseURL },
          { name: "active_org_id", value: orgId, url: baseURL },
          { name: "has_org", value: "true", url: baseURL },
        ]);

        const errors: string[] = [];
        page.on("pageerror", (error) => errors.push(error.message));
        page.on("console", (message) => {
          if (message.type() === "error" && /hydrat/i.test(message.text())) {
            errors.push(message.text());
          }
        });
        const email = `invite-${width}-${colorScheme}@example.test`;
        await page.goto("/clients");
        const modal = page.getByRole("dialog", { name: "Add client" });
        for (let attempt = 0; attempt < 2; attempt++) {
          await page
            .getByRole("button", { name: "Add Client", exact: true })
            .click();
          await modal.getByLabel("Company name").fill("Example Agency");
          await modal.getByLabel("Contact name").fill("Avery");
          await modal.getByLabel("Email address").fill(email);
          await modal
            .getByRole("button", { name: "Add client and send invite" })
            .click();
          if (attempt === 0) await expect(modal).toBeHidden();
        }

        await expect(modal.getByRole("alert")).toHaveText(
          "A pending invitation already exists for this client.",
        );
        const resend = modal.getByRole("button", { name: "Resend invite" });
        await expect(resend).toBeVisible();
        await page.screenshot({
          path: testInfo.outputPath(
            `client-invitation-${width}-${colorScheme}.png`,
          ),
          style: "nextjs-portal { display: none; }",
        });
        const id = randomUUID();
        const timestamp = String(Math.floor(Date.now() / 1000));
        const body = JSON.stringify({
          type: "email.bounced",
          data: {
            to: [email],
            bounce: { type: "Transient", subType: "ContentRejected" },
          },
        });
        const signature = createHmac("sha256", "local-invite-webhook")
          .update(`${id}.${timestamp}.${body}`)
          .digest("base64");
        const bounce = await request.post("/api/webhooks/resend", {
          headers: {
            "content-type": "application/json",
            "svix-id": id,
            "svix-timestamp": timestamp,
            "svix-signature": `v1,${signature}`,
          },
          data: body,
        });
        expect(bounce.ok()).toBe(true);

        await resend.click();
        await expect(modal).toBeHidden();

        const messages = await request.get(`${fixtureOrigin}/invitation-mail`, {
          params: { email },
        });
        expect(messages.ok()).toBe(true);
        const deliveries = deliveriesFixture.parse(await messages.json());
        expect(deliveries[0].url).not.toBe(deliveries[1].url);
        for (const { url, hasLocalLink, tokenSaved } of deliveries) {
          const link = new URL(url);
          expect(link.origin).toBe(DEFAULT_APP_ORIGIN);
          expect(link.pathname).toBe("/client/auth");
          expect(link.searchParams.get("token")).toMatch(/^[a-f0-9]{64}$/);
          expect(hasLocalLink).toBe(false);
          expect(tokenSaved).toBe(true);
        }
        await context.clearCookies();
        await page.emulateMedia({
          colorScheme,
          reducedMotion: colorScheme === "dark" ? "reduce" : "no-preference",
        });
        const token = new URL(deliveries[1].url).searchParams.get("token")!;
        expect(
          (
            await page.goto(`/invite/accept?${new URLSearchParams({ token })}`)
          )?.ok(),
        ).toBe(true);
        const signUp = page.getByRole("tabpanel", { name: "Create Account" });
        await expect(
          signUp.getByRole("button", { name: "Create Account & Accept" }),
        ).toBeVisible();
        await expect(signUp.getByLabel("Email address")).toHaveValue(email);
        await expect(signUp.getByLabel("Full name")).toHaveValue("Avery");
        await expect(
          page.getByLabel("Password", { exact: true }),
        ).toHaveAttribute("autocomplete", "new-password");
        await expect(page.getByLabel("Confirm password")).toHaveAttribute(
          "autocomplete",
          "new-password",
        );
        await page.screenshot({
          path: testInfo.outputPath(
            `accept-invite-${width}-${colorScheme}.png`,
          ),
          style: "nextjs-portal { display: none; }",
        });
        const password = page.getByLabel("Password", { exact: true });
        await password.fill("short");
        await page.getByLabel("Confirm password").fill("short");
        await page
          .getByRole("button", { name: "Create Account & Accept" })
          .click();
        await expect(password).toHaveAttribute("aria-invalid", "true");
        await expect(password).toHaveAccessibleDescription(
          /Password must be at least 8 characters/,
        );
        await page.getByRole("tab", { name: "Sign In", exact: true }).click();
        const signIn = page.getByRole("tabpanel", { name: "Sign In" });
        await expect(signIn.getByLabel("Email address")).toHaveAttribute(
          "autocomplete",
          "username",
        );
        await expect(
          signIn.getByLabel("Password", { exact: true }),
        ).toHaveAttribute("autocomplete", "current-password");
        expect(errors).toEqual([]);
      });
    });
  }
}
