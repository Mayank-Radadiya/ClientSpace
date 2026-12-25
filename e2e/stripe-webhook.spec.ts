import { expect, test } from "@playwright/test";
import Stripe from "stripe";

test("Stripe webhook rejects unsigned traffic and acknowledges a signed unrelated event", async ({
  request,
}) => {
  const path = "/api/webhooks/stripe";
  const unsigned = await request.post(path, { data: {}, maxRedirects: 0 });
  expect(unsigned.status()).toBe(400);
  expect(await unsigned.json()).toEqual({ error: "Missing signature" });

  const payload = JSON.stringify({
    id: "evt_playwright",
    type: "customer.updated",
    data: { object: {} },
  });
  const signer = new Stripe("sk_test_playwright_fixture");
  const signature = signer.webhooks.generateTestHeaderString({
    payload,
    secret: "whsec_playwright_fixture",
  });
  const signed = await request.post(path, {
    data: payload,
    headers: {
      "stripe-signature": signature,
      "content-type": "application/json",
    },
    maxRedirects: 0,
  });
  expect(signed.status()).toBe(200);
  expect(await signed.json()).toEqual({ ignored: true });
});
