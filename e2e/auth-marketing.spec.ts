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

function collectBrowserErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (
      message.type() === "error" ||
      /hydrat|\x23418\b/i.test(message.text())
    ) {
      errors.push(message.text());
    }
  });
  return errors;
}

async function expectNoHorizontalOverflow(page: Page) {
  expect(
    await page.evaluate(() => {
      const { scrollWidth, clientWidth } = document.documentElement;
      return scrollWidth - clientWidth;
    }),
  ).toBeLessThanOrEqual(0);
}

async function actionCardReadability(card: Locator) {
  return card.evaluate((element) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d")!;
    const background = getComputedStyle(
      element.closest(".landing")!,
    ).backgroundColor;
    const luminance = (color: Uint8ClampedArray) =>
      [0.2126, 0.7152, 0.0722].reduce((sum, weight, index) => {
        const channel = color[index]! / 255;
        return (
          sum +
          weight *
            (channel <= 0.04045
              ? channel / 12.92
              : ((channel + 0.055) / 1.055) ** 2.4)
        );
      }, 0);
    const sample = (color: string, opacity = 1) => {
      context.globalAlpha = 1;
      context.fillStyle = background;
      context.fillRect(0, 0, 1, 1);
      context.globalAlpha = opacity;
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      return luminance(context.getImageData(0, 0, 1, 1).data);
    };

    // Check every decorative gradient endpoint over the page background,
    // including the untinted background, rather than assuming a flat card.
    const backgrounds = [sample(background)];
    for (const child of element.children) {
      const style = getComputedStyle(child);
      if (style.backgroundImage === "none") continue;
      for (const stop of ["from", "via", "to"]) {
        const color = style.getPropertyValue(`--tw-gradient-${stop}`).trim();
        if (color && CSS.supports("color", color)) {
          backgrounds.push(sample(color, Number(style.opacity)));
        }
      }
    }

    const bounds = element.getBoundingClientRect();
    return Array.from(element.querySelectorAll("p, h3, span")).map((text) => {
      const range = document.createRange();
      range.selectNodeContents(text);
      const lines = Array.from(range.getClientRects());
      const foreground = sample(getComputedStyle(text).color);
      return {
        text: text.textContent,
        contained: lines.every(
          (line) =>
            line.top >= bounds.top &&
            line.bottom <= bounds.bottom &&
            line.left >= bounds.left &&
            line.right <= bounds.right,
        ),
        contrast: Math.min(
          ...backgrounds.map(
            (value) =>
              (Math.max(foreground, value) + 0.05) /
              (Math.min(foreground, value) + 0.05),
          ),
        ),
      };
    });
  });
}

async function expectComparisonHeadingsToFit(page: Page, width: number) {
  const product = page.getByRole("heading", {
    name: "Your team",
    exact: true,
  });
  const legacy = page.getByRole("heading", {
    name: "Your client",
    exact: true,
  });
  await expect(product).toBeVisible();
  await expect(legacy).toBeVisible();

  const headings = await product.or(legacy).evaluateAll(async (elements) => {
    await document.fonts.ready;
    return elements.map((heading) => {
      const text = document.createRange();
      text.selectNodeContents(heading);
      const { left, right } = text.getBoundingClientRect();
      const column = heading.getBoundingClientRect();
      return { left, right, columnWidth: column.width };
    });
  });
  for (const heading of headings) {
    expect(heading.left).toBeGreaterThanOrEqual(0);
    expect(heading.right).toBeLessThanOrEqual(width);
  }

  const [productBounds, legacyBounds] = headings;
  expect(productBounds!.right).toBeLessThanOrEqual(legacyBounds!.left);
  if (width === 360) {
    expect(productBounds!.columnWidth).toBeCloseTo(legacyBounds!.columnWidth);
  } else {
    expect(productBounds!.columnWidth).toBeGreaterThan(
      2 * legacyBounds!.columnWidth,
    );
  }
}

for (const width of [360, 1440]) {
  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`Public shell at ${width}px in ${colorScheme} mode`, () => {
      test.use({ viewport: { width, height: 900 }, colorScheme });

      for (const reducedMotion of ["no-preference", "reduce"] as const) {
        test.describe(`With motion ${reducedMotion}`, () => {
          test.use({ reducedMotion });

          test("keeps all client action cards readable and contained", async ({
            page,
          }, testInfo) => {
            const errors = collectBrowserErrors(page);
            expect((await page.goto("/"))?.ok()).toBe(true);
            await expect(page.locator("html")).toHaveClass(
              new RegExp(`\\b${colorScheme}\\b`),
            );
            const section = page.locator("section").filter({
              has: page.getByRole("heading", { name: /^What clients can do/ }),
            });
            const cards = section.locator(".carousel-track > div");
            await expect(cards).toHaveCount(3);

            for (const card of await cards.all()) {
              expect((await card.boundingBox())!.height).toBeGreaterThanOrEqual(
                180,
              );
              await card.scrollIntoViewIfNeeded();
              await expect(card).toHaveCSS("opacity", "1");
              const quote = card.locator("p");
              await expect(quote).toBeVisible();
              await expect(quote).toBeInViewport({ ratio: 1 });
              const readability = await actionCardReadability(card);
              expect(readability).toHaveLength(3);
              for (const text of readability) {
                expect(text.contained, text.text ?? "").toBe(true);
                expect(text.contrast, text.text ?? "").toBeGreaterThanOrEqual(
                  4.5,
                );
              }
              await testInfo.attach("actionCard-readability", {
                body: JSON.stringify(readability),
                contentType: "application/json",
              });
              await expectNoHorizontalOverflow(page);
            }
            expect(errors).toEqual([]);
            if (reducedMotion === "reduce") {
              await cards.first().scrollIntoViewIfNeeded();
              await page.screenshot({
                path: testInfo.outputPath(
                  `actionCards-${width}-${colorScheme}.png`,
                ),
              });
            }
          });

          test("hydrates without browser errors or horizontal overflow", async ({
            page,
          }, testInfo) => {
            const errors = collectBrowserErrors(page);
            expect((await page.goto("/login"))?.ok()).toBe(true);
            await expect(page.locator("html")).toHaveClass(
              new RegExp(`\\b${colorScheme}\\b`),
            );

            // Toggling the password proves the rendered form has hydrated.
            await page.getByRole("button", { name: "Show password" }).click();
            await expect(
              page.getByLabel("Password", { exact: true }),
            ).toHaveAttribute("type", "text");
            await page.getByRole("button", { name: "Hide password" }).click();
            await expectNoHorizontalOverflow(page);
            expect(errors).toEqual([]);
            await page.screenshot({
              path: testInfo.outputPath(
                `login-${width}-${colorScheme}-${reducedMotion}.png`,
              ),
            });
          });
        });
      }

      test.describe("With reduced motion", () => {
        test.use({ reducedMotion: "reduce" });

        test("renders the landing hero without browser errors or horizontal overflow", async ({
          page,
        }, testInfo) => {
          const errors = collectBrowserErrors(page);
          expect((await page.goto("/"))?.ok()).toBe(true);
          await expect(page.locator("html")).toHaveClass(
            new RegExp(`\\b${colorScheme}\\b`),
          );
          const hero = page.locator("#hero");
          await expect(hero.getByRole("heading", { level: 1 })).toBeVisible();

          // The desktop FAQ and mobile navigation both require hydration.
          if (width === 360) {
            await page.getByRole("button", { name: "Open menu" }).click();
            const close = page.getByRole("button", { name: "Close menu" });
            await close.click();
            await expect(close).toBeHidden();
          } else {
            const question = page.getByRole("button", {
              name: "Do my clients need to create an account?",
            });
            await question.click();
            await expect(question).toHaveAttribute("aria-expanded", "true");
            await question.click();
            await page.evaluate(() => window.scrollTo(0, 0));
          }

          await expectNoHorizontalOverflow(page);
          await expectComparisonHeadingsToFit(page, width);
          expect(errors).toEqual([]);
          await page.screenshot({
            path: testInfo.outputPath(`landing-${width}-${colorScheme}.png`),
          });
        });
      });
    });
  }
}

test.describe("First paint of the reduced-motion hero", () => {
  test.use({ javaScriptEnabled: false, reducedMotion: "reduce" });

  test("serves visible hero copy before hydration", async ({ page }) => {
    expect((await page.goto("/"))?.ok()).toBe(true);
    const intro = page.getByText(/^Invoices, approvals, files and updates/);
    await expect(intro).toBeAttached();
    expect(
      await intro.evaluate((element) => {
        for (
          let ancestor: Element | null = element;
          ancestor && ancestor.id !== "hero";
          ancestor = ancestor.parentElement
        ) {
          if (getComputedStyle(ancestor).opacity === "0") return false;
        }
        return true;
      }),
    ).toBe(true);
  });
});

test("the hero responds to changes in the system motion preference", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect((await page.goto("/"))?.ok()).toBe(true);
  const copy = page
    .locator("#hero")
    .getByRole("heading", { level: 1 })
    .locator("..");
  await page.evaluate(() => window.scrollTo(0, 180));
  await expect(copy).toHaveCSS("opacity", "1");

  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect
    .poll(() => copy.evaluate((node) => Number(getComputedStyle(node).opacity)))
    .toBeLessThan(1);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(copy).toHaveCSS("opacity", "1");
});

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
        page
          .getByRole("banner")
          .getByRole("link", { name: "Sign up", exact: true }),
      ).toHaveAttribute("href", "/sign-up");
      await expect(
        page.getByRole("banner").getByRole("link", { name: "Sign in" }),
      ).toHaveAttribute("href", "/login");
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

      const registrationLinks = page
        .getByRole("main")
        .getByRole("link", { name: "Sign up", exact: true });
      await expect(registrationLinks).toHaveCount(4);
      for (const link of await registrationLinks.all()) {
        await expect(link).toHaveAttribute("href", "/sign-up");
      }
      await expect(page.locator('main input[type="email"]')).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Subscribe" })).toHaveCount(
        0,
      );

      const signUp = page
        .getByRole("banner")
        .getByRole("link", { name: "Sign up", exact: true });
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
