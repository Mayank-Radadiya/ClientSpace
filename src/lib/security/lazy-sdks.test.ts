import { afterEach, expect, it, vi } from "vitest";

vi.mock("@/db", () => ({ db: {} }));
vi.mock("@/db/pool", () => ({ pool: vi.fn() }));

afterEach(() => vi.unstubAllEnvs());

it("imports Stripe and both Resend consumers without provider keys", async () => {
  vi.stubEnv("STRIPE_SECRET_KEY", undefined);
  vi.stubEnv("RESEND_API_KEY", undefined);
  const [{ stripe, getStripe }, { getResend }, email, worker] =
    await Promise.all([
      import("@/lib/stripe/server"),
      import("@/lib/resend/server"),
      import("@/emails/send"),
      import("@/inngest/functions/notification-dispatch"),
    ]);
  expect(email.sendClientInviteEmail).toBeTypeOf("function");
  expect(worker.notificationDispatch).toBeDefined();
  expect(() => getStripe()).toThrow(/STRIPE_SECRET_KEY/);
  expect(() => getResend()).toThrow(/RESEND_API_KEY/);

  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_unit_fixture");
  vi.stubEnv("RESEND_API_KEY", "re_unit_fixture");
  expect(stripe.paymentIntents).toBe(getStripe().paymentIntents);
  const { getApiField } = stripe;
  expect(getApiField("host")).toBe(getStripe().getApiField("host"));
  expect(getResend()).toBe(getResend());
});
