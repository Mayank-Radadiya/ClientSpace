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

async function featureReadability(copy: Locator) {
  return copy.evaluate((element) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d")!;
    const background = getComputedStyle(
      element.closest("section")!,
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

    const surface = sample(background);
    const bounds = element.getBoundingClientRect();
    return Array.from(element.querySelectorAll("h3, li")).map((text) => {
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
        contrast:
          (Math.max(foreground, surface) + 0.05) /
          (Math.min(foreground, surface) + 0.05),
      };
    });
  });
}

async function expectComparisonToFit(page: Page, width: number) {
  const section = page.getByRole("region", {
    name: "Your team and your client",
  });
  const table = section.getByRole("table");
  if (width < 640) {
    await expect(table).toBeHidden();
    const workflow = section.getByRole("heading", {
      name: "Files",
      exact: true,
    });
    await expect(workflow).toBeVisible();
    const comparison = workflow.locator("..");
    await expect(
      comparison.getByText("Your team", { exact: true }),
    ).toBeVisible();
    await expect(
      comparison.getByText("Your client", { exact: true }),
    ).toBeVisible();
  } else {
    await expect(
      table.getByRole("columnheader", { name: "Your team" }),
    ).toBeVisible();
    await expect(
      table.getByRole("columnheader", { name: "Your client" }),
    ).toBeVisible();
    await expect(table.getByRole("row")).toHaveCount(5);
  }
  const issues = await section.evaluate(async (region) => {
    await document.fonts.ready;
    const visible = (selector: string) =>
      Array.from(region.querySelectorAll(selector)).filter(
        (element) => element.getClientRects().length > 0,
      );
    const regionBounds = region.getBoundingClientRect();
    const failures: string[] = [];

    for (const row of visible("tr, dl > div")) {
      const textBounds = Array.from(row.children).map((cell) => {
        const bounds = cell.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(cell);
        const lines = Array.from(range.getClientRects());
        const label = cell.textContent?.trim() ?? "";
        for (const line of lines) {
          if (
            line.left < Math.max(bounds.left, regionBounds.left, 0) - 1 ||
            line.right >
              Math.min(
                bounds.right,
                regionBounds.right,
                document.documentElement.clientWidth,
              ) +
                1 ||
            line.top < bounds.top - 1 ||
            line.bottom > bounds.bottom + 1
          )
            failures.push(`Text outside its cell: ${label}`);
        }
        return { label, lines };
      });

      for (const [index, cell] of textBounds.entries()) {
        for (const other of textBounds.slice(index + 1)) {
          if (
            cell.lines.some((line) =>
              other.lines.some(
                (next) =>
                  line.left < next.right &&
                  next.left < line.right &&
                  line.top < next.bottom &&
                  next.top < line.bottom,
              ),
            )
          )
            failures.push(`Overlapping text: ${cell.label} / ${other.label}`);
        }
      }
    }
    return failures;
  });
  expect(issues).toEqual([]);
}
for (const width of [360, 1440]) {
  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`Public shell at ${width}px in ${colorScheme} mode`, () => {
      test.use({ viewport: { width, height: 900 }, colorScheme });

      for (const reducedMotion of ["no-preference", "reduce"] as const) {
        test.describe(`With motion ${reducedMotion}`, () => {
          test.use({ reducedMotion });

          test("keeps all four feature showcases readable and contained", async ({
            page,
          }, testInfo) => {
            const errors = collectBrowserErrors(page);
            expect((await page.goto("/"))?.ok()).toBe(true);
            await expect(page.locator("html")).toHaveClass(
              new RegExp(`\\b${colorScheme}\\b`),
            );
            await page.evaluate(() => document.fonts.ready);
            const articles = page.locator("#features article");
            await expect(articles).toHaveCount(4);

            for (const article of await articles.all()) {
              await article.scrollIntoViewIfNeeded();
              await expect(article.getByText("Example preview")).toBeVisible();
              const copy = article
                .getByRole("heading", { level: 3 })
                .locator("..");
              await expect(copy).toBeInViewport({ ratio: 1 });
              const readability = await featureReadability(copy);
              expect(readability).toHaveLength(4);
              for (const text of readability) {
                expect(text.contained, text.text ?? "").toBe(true);
                expect(text.contrast, text.text ?? "").toBeGreaterThanOrEqual(
                  4.5,
                );
              }
              await testInfo.attach("feature-readability", {
                body: JSON.stringify(readability),
                contentType: "application/json",
              });
            }
            await expectNoHorizontalOverflow(page);
            expect(errors).toEqual([]);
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
          await expectComparisonToFit(page, width);
          const preview = hero.getByRole("group", { name: "Example preview" });
          await expect(
            preview.getByRole("list", { name: "File review lifecycle" }),
          ).toBeVisible();
          await expect(preview.getByText("INV-001")).toBeVisible();
          await expect(
            page.getByRole("table", { name: "Compare plans" }).getByRole("row"),
          ).toHaveCount(5);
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
    const intro = page.getByText(/^Share files for feedback/);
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

test.describe("Mobile landing anchor navigation", () => {
  test.use({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });

  test("moves keyboard focus to the destination heading, preserving the fragment", async ({
    page,
  }) => {
    expect((await page.goto("/"))?.ok()).toBe(true);
    const menu = page.getByRole("navigation", { name: "Main", exact: true });
    const trigger = page.getByRole("button", { name: /^(Open|Close) menu$/ });
    const destinations = [
      ["Features", "features"],
      ["How it works", "how-it-works"],
      ["Plans", "pricing"],
      ["FAQ", "faq"],
    ];

    for (const [name, id] of destinations) {
      await trigger.focus();
      await trigger.press("Enter");
      const link = menu.getByRole("link", { name, exact: true });
      await link.focus();
      await link.press("Enter");

      await expect(menu).toBeHidden();
      await expect(page).toHaveURL(new RegExp(`#${id}$`));
      const heading = page.locator(`#${id} h2`).first();
      await expect(heading.and(page.locator(":focus-visible"))).toBeFocused();
      await expect(heading).toBeInViewport();
    }

    await trigger.press("Enter");
    const link = menu.getByRole("link", { name: "Features" });
    await link.focus();
    await link.press("Escape");
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();
  });
});

test("marketing indexing follows deployment policy while sign-in stays private", async ({
  page,
}) => {
  expect((await page.goto("/"))?.ok()).toBe(true);
  const robots = page.locator('meta[name="robots"]');
  const production = process.env.VERCEL_ENV === "production";
  await expect(robots).toHaveAttribute(
    "content",
    production ? "index, follow" : "noindex, nofollow",
  );
  expect((await page.goto("/login"))?.ok()).toBe(true);
  await expect(robots).toHaveAttribute("content", "noindex, nofollow");
});
