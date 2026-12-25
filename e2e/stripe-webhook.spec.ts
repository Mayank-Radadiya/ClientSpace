import { expect, test } from "@playwright/test";

test("Stripe webhook rejects public unsigned traffic without redirecting", async ({
  request,
}) => {
  const response = await request.post("/api/webhooks/stripe", {
    data: { type: "payment_intent.succeeded" },
    maxRedirects: 0,
  });

  const responseErrors: Record<number, string> = {
    400: "Missing signature",
    503: "Webhook unavailable",
  };
  expect(Object.keys(responseErrors).map(Number)).toContain(response.status());
  expect(await response.json()).toEqual({
    error: responseErrors[response.status()],
  });
});
