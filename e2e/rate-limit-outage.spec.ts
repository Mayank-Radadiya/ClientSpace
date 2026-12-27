import { expect, test } from "@playwright/test";

test("public signing pages do not disclose contract data without production Redis", async ({
  page,
}) => {
  const token = "10000000-0000-4000-8000-000000000001";
  await page.goto(`/sign/${token}`);
  await expect(
    page.getByRole("heading", { name: "Signing temporarily unavailable" }),
  ).toBeVisible();
  await expect(
    page.getByText(
      "Service temporarily unavailable. Please try again shortly.",
    ),
  ).toBeVisible();
  await page.goto(`/sign/${token}/success`);
  await expect(
    page.getByRole("heading", { name: "Signing status unavailable" }),
  ).toBeVisible();
});

test("unconfigured production serves the sign-in form and blocks auth submissions safely", async ({
  request,
}) => {
  const form = await request.get("/login");
  expect(form.status()).toBe(200);
  const submission = await request.post("/login", {
    form: { email: "member@example.test", password: "example-password" },
  });
  expect(submission.status()).toBe(503);
  expect(await submission.text()).toBe(
    "Service temporarily unavailable. Please try again shortly.",
  );
});
