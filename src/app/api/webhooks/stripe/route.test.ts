import Stripe from "stripe";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const { send, withSystemRLS, insert, update, lock } = vi.hoisted(() => ({
  send: vi.fn(),
  withSystemRLS: vi.fn(),
  insert: vi.fn(),
  update: vi.fn(),
  lock: vi.fn(),
}));
vi.mock("@/db/createDrizzleClient", () => ({ withSystemRLS }));
vi.mock("@/inngest/client", () => ({ inngest: { send } }));

const secret = "whsec_synthetic";
const signer = new Stripe("sk_test_fixture");
const invoiceId = "917e4a67-2edc-41bc-8ae5-c4a154504731";
const stripeAccountId = "acct_fixture";
const payment = {
  id: "pi_fixture",
  amount_received: 4500,
  amount: 4600,
  currency: "usd",
  payment_method_types: ["card"],
  metadata: { invoiceId },
  transfer_data: { destination: stripeAccountId },
};
type Receipt = {
  eventId: string;
  eventType: string;
  status: string;
  lastError: string | null;
};
let receipt: Receipt | undefined;

function signedRequest(
  type = "payment_intent.succeeded",
  object: object = payment,
  account?: string,
) {
  const body = JSON.stringify(
    {
      id: "evt_fixture",
      type,
      object: "event",
      account,
      data: { object },
    },
    null,
    2,
  );
  const signature = signer.webhooks.generateTestHeaderString({
    payload: body,
    secret,
  });
  return new Request("http://localhost/api/webhooks/stripe", {
    method: "POST",
    body,
    headers: { "stripe-signature": signature },
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", secret);
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_fixture");
  receipt = undefined;
  insert.mockImplementation((values: Receipt) => {
    receipt ??= { ...values, status: "received" };
  });
  update.mockImplementation((values: Partial<Receipt>) => {
    if (receipt) Object.assign(receipt, values);
  });
  lock.mockImplementation(() => (receipt ? [{ ...receipt }] : []));
  withSystemRLS.mockImplementation((operation) =>
    operation({
      insert: () => ({
        values: (values: Receipt) => ({
          onConflictDoNothing: () => insert(values),
        }),
      }),
      select: () => ({ from: () => ({ where: () => ({ for: lock }) }) }),
      update: () => ({
        set: (values: Partial<Receipt>) => ({ where: () => update(values) }),
      }),
    }),
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("Stripe webhook", () => {
  it.each([undefined, ""])(
    "fails closed when the signing secret is %s",
    async (value) => {
      vi.stubEnv("STRIPE_WEBHOOK_SECRET", value);
      expect((await POST(signedRequest())).status).toBe(503);
      expect(withSystemRLS).not.toHaveBeenCalled();
    },
  );

  it.each([undefined, "invalid"])(
    "rejects a missing or invalid signature (%s)",
    async (signature) => {
      const request = signedRequest();
      if (signature) request.headers.set("stripe-signature", signature);
      else request.headers.delete("stripe-signature");
      expect((await POST(request)).status).toBe(400);
      expect(withSystemRLS).not.toHaveBeenCalled();
    },
  );

  it("checks the signature against the original bytes", async () => {
    const request = signedRequest();
    const body = await request.text();
    const modified = new Request(request.url, {
      method: "POST",
      headers: request.headers,
      body: body + " ",
    });
    expect((await POST(modified)).status).toBe(400);
  });

  it("rejects a streaming body over the size limit even with a small Content-Length", async () => {
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(512 * 1024));
        controller.enqueue(new Uint8Array(1));
      },
      cancel,
    });
    const init = {
      method: "POST",
      body,
      duplex: "half",
      headers: {
        "stripe-signature": "invalid",
        "content-length": "1",
      },
    };
    expect(
      (await POST(new Request("http://localhost/api/webhooks/stripe", init)))
        .status,
    ).toBe(413);
    expect(cancel).toHaveBeenCalledOnce();
    expect(withSystemRLS).not.toHaveBeenCalled();
  });

  const common = {
    eventId: "evt_fixture",
    stripeAccountId,
    paymentIntentId: "pi_fixture",
    invoiceId,
  };
  it.each([
    [
      "payment_intent.succeeded",
      payment,
      undefined,
      "stripe/payment.succeeded",
      {
        ...common,
        amount: 4500,
        currency: "usd",
        paymentMethod: "card",
      },
    ],
    [
      "payment_intent.payment_failed",
      { ...payment, transfer_data: null },
      stripeAccountId,
      "stripe/payment.failed",
      {
        ...common,
        errorMessage: "Payment attempt failed.",
      },
    ],
    [
      "account.updated",
      { id: stripeAccountId, charges_enabled: true, payouts_enabled: false },
      undefined,
      "stripe/account.updated",
      {
        eventId: "evt_fixture",
        stripeAccountId,
        chargesEnabled: true,
        payoutsEnabled: false,
      },
    ],
  ] as const)(
    "records %s and sends its exact event contract",
    async (type, object, account, name, data) => {
      const response = await POST(signedRequest(type, object, account));
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ received: true });
      expect(receipt).toEqual({
        eventId: "evt_fixture",
        eventType: type,
        status: "received",
        lastError: null,
      });
      expect(insert).toHaveBeenCalledBefore(send);
      expect(lock).toHaveBeenCalledWith("update");
      expect(send).toHaveBeenCalledExactlyOnceWith({
        id: "evt_fixture",
        name,
        data,
      });
    },
  );

  it("acknowledges a duplicate without enqueueing twice", async () => {
    expect((await POST(signedRequest())).status).toBe(200);
    const response = await POST(signedRequest());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ duplicate: true });
    expect(send).toHaveBeenCalledOnce();
  });

  it("marks an enqueue failure safely and retries the same event ID", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    send.mockRejectedValueOnce(new Error("customer@example.invalid"));
    expect((await POST(signedRequest())).status).toBe(500);
    expect(receipt).toMatchObject({
      status: "failed",
      lastError: "inngest_enqueue_failed",
    });
    expect(log.mock.calls).toEqual([["[stripe-webhook] Event handoff failed"]]);
    expect((await POST(signedRequest())).status).toBe(200);
    expect(receipt).toMatchObject({ status: "received", lastError: null });
    expect(send.mock.calls[0]).toEqual(send.mock.calls[1]);
  });

  it("resumes a receipt recorded before an interrupted enqueue", async () => {
    receipt = {
      eventId: "evt_fixture",
      eventType: "payment_intent.succeeded",
      status: "received",
      lastError: "inngest_enqueue_pending",
    };
    expect((await POST(signedRequest())).status).toBe(200);
    expect(send).toHaveBeenCalledOnce();
    expect(receipt.lastError).toBeNull();
  });

  it("acknowledges unrelated event types without sending or writing", async () => {
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    const response = await POST(
      signedRequest("customer.updated", { email: "customer@example.invalid" }),
    );
    expect(await response.json()).toEqual({ ignored: true });
    expect(log.mock.calls).toEqual([
      ["[stripe-webhook] Ignored event", "customer.updated"],
    ]);
    expect(withSystemRLS).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });
});
