import { expect, test } from "@playwright/test";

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
