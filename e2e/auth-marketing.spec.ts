import { expect, test, type Locator, type Page } from "@playwright/test";

async function expectTabOrder(page: Page, controls: Locator[]) {
  for (const control of controls) {
    await page.keyboard.press("Tab");
    await expect(control.and(page.locator(":focus-visible"))).toBeFocused();
  }
}

function authNavigation(page: Page) {
  return [
    page.getByRole("link", { name: "Back to site" }),
    page.getByRole("button", { name: "Switch theme" }),
  ];
}

test("requires sign-in for onboarding with a stale workspace cookie", async ({
  context,
  page,
  baseURL,
}) => {
  await context.addCookies([{ name: "has_org", value: "true", url: baseURL }]);
  await page.goto("/onboarding");

  await expect(page).toHaveURL(/\/login$/);
  await expect(
    page.getByRole("heading", { name: "Welcome back" }),
  ).toBeVisible();
});

test("sends a serialized return path with the sign-in form", async ({
  page,
}) => {
  const destination = "/projects/café;report?name=東京;draft#résumé";
  await page.goto(`/login?next=${encodeURIComponent(destination)}`);
  await page.route(
    (url) => url.pathname === "/login",
    (route) =>
      route.request().method() === "POST" ? route.abort() : route.continue(),
  );

  await page
    .getByRole("textbox", { name: "Email address" })
    .fill("member@example.test");
  await page.getByLabel("Password", { exact: true }).fill("example-password");
  const submission = page.waitForRequest(
    (request) =>
      request.method() === "POST" &&
      new URL(request.url()).pathname === "/login",
  );
  await page.getByRole("button", { name: "Sign in" }).click();

  expect((await submission).postData()).toContain(
    "/projects/caf%C3%A9%3Breport?name=%E6%9D%B1%E4%BA%AC%3Bdraft#r%C3%A9sum%C3%A9",
  );
});

for (const width of [360, 1440]) {
  test.describe(`Unauthenticated marketing and auth at ${width}px`, () => {
    test.use({ viewport: { width, height: 800 } });

    test("landing CTAs use auth routes and section links have targets", async ({
      page,
    }) => {
      await page.goto("/");

      if (width === 360) {
        await page.getByRole("button", { name: "Open menu" }).click();
      }

      await expect(
        page.getByRole("link", { name: /^Get started/ }),
      ).toHaveAttribute("href", "/sign-up");
      await expect(page.getByRole("link", { name: "Sign in" })).toHaveAttribute(
        "href",
        "/login",
      );
      await expect(
        page.locator(
          'a:is([href="/signup"], [href="/contact"], [href="/terms"], [href="/privacy"])',
        ),
      ).toHaveCount(0);

      const brokenAnchors = await page
        .locator('a[href^="#"]')
        .evaluateAll((links) =>
          links
            .map((link) => link.getAttribute("href") ?? "")
            .filter((href) => !document.getElementById(href.slice(1))),
        );
      expect(brokenAnchors).toEqual([]);

      if (width === 360) {
        await page.getByRole("button", { name: "Close menu" }).click();
      }

      const trialLinks = page.getByRole("link", { name: "Start free trial" });
      await expect(trialLinks).toHaveCount(4);
      for (const link of await trialLinks.all()) {
        await expect(link).toHaveAttribute("href", "/sign-up");
      }
      await expect(page.locator('main input[type="email"]')).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Subscribe" })).toHaveCount(
        0,
      );

      const signUp = page.getByRole("link", { name: "Sign up", exact: true });
      await expect(signUp).toHaveAttribute("href", "/sign-up");
      await signUp.click();
      await expect(page).toHaveURL(/\/sign-up$/);
      await expect(
        page.getByRole("heading", { name: "Create an account" }),
      ).toBeVisible();
    });

    test("login fields and links are labelled and keyboard accessible", async ({
      page,
    }) => {
      const response = await page.goto("/login");
      expect(response?.ok()).toBe(true);
      await expect(
        page.getByRole("heading", { name: "Welcome back" }),
      ).toBeVisible();

      const forgotPassword = page.getByRole("link", {
        name: "Forgot password?",
      });
      const signUp = page.getByRole("link", { name: "Sign up" });
      await expect(forgotPassword).toHaveAttribute("href", "/forgot-password");
      await expect(signUp).toHaveAttribute("href", "/sign-up");
      await expectTabOrder(page, [
        ...authNavigation(page),
        page.getByRole("textbox", { name: "Email address" }),
        forgotPassword,
        page.getByLabel("Password", { exact: true }),
        page.getByRole("button", { name: "Show password" }),
        page.getByRole("button", { name: "Sign in" }),
        signUp,
      ]);
    });

    test("sign-up fields are labelled and keyboard accessible", async ({
      page,
    }) => {
      const response = await page.goto("/sign-up");
      expect(response?.ok()).toBe(true);
      await expect(
        page.getByRole("heading", { name: "Create an account" }),
      ).toBeVisible();

      const passwordToggles = page.getByRole("button", {
        name: "Show password",
      });
      const signIn = page.getByRole("link", { name: "Sign in" });
      await expect(signIn).toHaveAttribute("href", "/login");
      await expect(
        page.locator('a[href="/terms"], a[href="/privacy"]'),
      ).toHaveCount(0);
      await expectTabOrder(page, [
        ...authNavigation(page),
        page.getByRole("textbox", { name: "Full Name" }),
        page.getByRole("textbox", { name: "Email address" }),
        page.getByLabel("Password", { exact: true }),
        passwordToggles.nth(0),
        page.getByLabel("Confirm Password", { exact: true }),
        passwordToggles.nth(1),
        page.getByRole("button", { name: "Sign up" }),
        signIn,
      ]);
    });

    test("forgot-password is keyboard accessible and rejects an invalid email", async ({
      page,
    }) => {
      const response = await page.goto("/forgot-password");
      expect(response?.ok()).toBe(true);
      await expect(
        page.getByRole("heading", { name: "Reset password" }),
      ).toBeVisible();

      const email = page.getByRole("textbox", { name: "Email address" });
      const submit = page.getByRole("button", { name: "Send reset link" });
      const backToLogin = page.getByRole("link", { name: "Back to login" });
      await expect(backToLogin).toHaveAttribute("href", "/login");
      await expectTabOrder(page, [
        ...authNavigation(page),
        email,
        submit,
        backToLogin,
      ]);

      await email.fill("invalid-email");
      await submit.click();
      await expect(email.and(page.locator(":invalid"))).toBeFocused();
      await expect(page).toHaveURL(/\/forgot-password$/);
    });
  });
}

test.describe("Sign-in feedback", () => {
  test("announces a rejected sign-in through one dismissible toast", async ({
    page,
  }) => {
    const message = "Invalid email or password. Please try again.";

    await page.route(
      (url) => url.pathname === "/login",
      async (route) => {
        if (route.request().method() !== "POST") return route.continue();

        // Supply the rejected Server Action result without a live account or rate limiter.
        return route.fulfill({
          contentType: "text/x-component",
          body: `0:${JSON.stringify({ a: { error: message }, f: "" })}\n`,
        });
      },
    );

    await page.goto("/login");
    await page
      .getByRole("textbox", { name: "Email address" })
      .fill("member@example.test");
    await page.getByLabel("Password", { exact: true }).fill("example-password");
    await page.getByRole("button", { name: "Sign in" }).click();

    const notifications = page.getByRole("region", { name: /^Notifications/ });
    await expect(notifications).toHaveCount(1);
    await expect(notifications).toHaveAttribute("aria-live", "polite");
    const toast = notifications
      .getByRole("listitem")
      .filter({ hasText: message });
    await expect(toast).toHaveCount(1);
    await expect(toast).toBeVisible();
    const close = toast.getByRole("button", { name: "Close toast" });
    await close.focus();
    await close.press("Enter");
    await expect(toast).toHaveCount(0);
  });
});
