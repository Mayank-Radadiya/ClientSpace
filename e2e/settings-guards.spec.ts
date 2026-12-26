import { expect, test } from "@playwright/test";

const paths = [
  "/settings",
  "/settings/profile",
  "/settings/business",
  "/settings/branding",
  "/settings/domain",
  "/settings/billing",
  "/settings/notifications",
  "/settings/appearance",
  "/contracts",
  "/activity",
  "/notifications",
];

for (const path of paths) {
  test(`${path} redirects signed-out users to login`, async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    const response = await page.goto(path, { waitUntil: "domcontentloaded" });

    await expect(page).toHaveURL(/\/login(?:\?.*)?$/);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("textbox", { name: /email/i })).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();
    expect(pageErrors).toEqual([]);
  });
}

test("an invalid signing link shows the unavailable state", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  const response = await page.goto("/sign/invalid-token/success");

  expect(response?.status()).toBe(200);
  await expect(
    page.getByRole("heading", { name: "Signing link unavailable" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Document signed" }),
  ).toHaveCount(0);
  await expect(page.locator('meta[name="referrer"]')).toHaveAttribute(
    "content",
    "no-referrer",
  );
  expect(pageErrors).toEqual([]);
});

test("the public fallback page links to the app and serves the preview image", async ({
  page,
}) => {
  await page.goto("/domain-not-found");

  await expect(
    page.getByRole("heading", { name: "This portal is unavailable" }),
  ).toBeVisible();
  const homeLink = page.getByRole("link", { name: "Return to homepage" });
  await expect(homeLink).toHaveAttribute("href", /^https?:\/\/[^/]+$/);

  const preview = await page.request.get("/og-image.png");
  expect(preview.ok()).toBe(true);
  expect(preview.headers()["content-type"]).toBe("image/png");
});

test("a portal notification keeps its workspace and destination through sign-in", async ({
  page,
}) => {
  const next =
    "/portal/invoices/10000000-0000-4000-8000-000000000001?from=email#total";
  const query = new URLSearchParams({
    orgId: "10000000-0000-4000-8000-000000000002",
    next,
  });
  const handoff = `/switch-org/open?${query}`;
  for (const method of ["GET", "HEAD"]) {
    const response = await page.request.fetch(handoff, {
      method,
      maxRedirects: 0,
    });
    expect(response.status()).toBe(303);
    expect(response.headers()["set-cookie"]).toBeUndefined();
  }
  await page.goto(handoff);

  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  const login = new URL(page.url());
  expect(login.pathname).toBe("/login");
  const selection = new URL(login.searchParams.get("next")!, login.origin);
  expect(selection.pathname).toBe("/switch-org/open");
  expect(selection.searchParams.get("orgId")).toBe(query.get("orgId"));
  expect(selection.searchParams.get("next")).toBe(next);
});

test("an expired session leaves workspace handoff reads cookie-free", async ({
  page,
}) => {
  const authHost = new URL(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321",
  ).hostname.split(".")[0];
  const session = Buffer.from(
    JSON.stringify({
      access_token: "expired-fixture-token",
      refresh_token: "fixture-refresh-token",
      expires_at: 1,
    }),
  ).toString("base64url");
  const query = new URLSearchParams({
    orgId: "10000000-0000-4000-8000-000000000002",
    next: "/portal/invoices",
  });

  for (const method of ["GET", "HEAD"]) {
    const response = await page.request.fetch(`/switch-org/open?${query}`, {
      method,
      headers: { cookie: `sb-${authHost}-auth-token=base64-${session}` },
      maxRedirects: 0,
    });
    expect(response.status()).toBe(303);
    expect(response.headers()["set-cookie"]).toBeUndefined();
    expect(new URL(response.headers().location!).pathname).toBe("/login");
  }
});

test("includes an inherited portal fragment in the serialized login submission", async ({
  page,
}) => {
  await page.goto("/portal/settings?from=email#profile;edit");
  const login = new URL(page.url());
  expect(login.pathname).toBe("/login");
  expect(login.hash).toBe("#profile;edit");
  await page.route(
    (url) => url.pathname === "/login",
    (route) =>
      route.request().method() === "POST" ? route.abort() : route.continue(),
  );

  await page
    .getByRole("textbox", { name: "Email address" })
    .fill("client@example.test");
  await page.getByLabel("Password", { exact: true }).fill("example-password");
  const submission = page.waitForRequest(
    (request) =>
      request.method() === "POST" &&
      new URL(request.url()).pathname === "/login",
  );
  await page.getByRole("button", { name: "Sign in" }).click();

  expect((await submission).postData()).toContain(
    "/portal/settings?from=email#profile%3Bedit",
  );
});
