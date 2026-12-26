import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  register: vi.fn(),
  queue: vi.fn(),
  postSlack: vi.fn(),
  contract: vi.fn(),
  invoice: vi.fn(),
}));
vi.mock("@/inngest/client", () => ({
  inngest: { createFunction: mocks.register },
}));
vi.mock("@/features/webhooks/server/deliveries", () => ({
  queueDeliveries: mocks.queue,
}));
vi.mock("@/db/createDrizzleClient", () => ({
  withSystemRLS: (run: (tx: object) => unknown) =>
    run({
      query: {
        contracts: { findFirst: mocks.contract },
        organizations: {
          findFirst: async () => ({
            ownerId: "owner",
            slackWebhookUrl: "https://hooks.slack.com/services/fixture",
          }),
        },
        notificationPreferences: {
          findFirst: async () => ({
            preferences: { "invoice.overdue": { slack: true } },
          }),
        },
      },
      select: () => ({
        from: () => ({
          where: (predicate: SQL) => ({
            for: () =>
              mocks.invoice(new PgDialect().sqlToQuery(predicate).params),
          }),
        }),
      }),
    }),
}));
vi.mock("@/lib/security/slack-webhook", async (original) => ({
  ...(await original<typeof import("@/lib/security/slack-webhook")>()),
  postSlackWebhook: mocks.postSlack,
}));

const orgId = "10000000-0000-4000-8000-000000000001";
const entityId = "10000000-0000-4000-8000-000000000002";
const occurredAt = "2026-07-11T12:00:00.123Z";
const ref = { id: "10000000-0000-4000-8000-000000000003", orgId };

function workerStep() {
  return {
    run: vi
      .fn()
      .mockImplementation((_name, run: () => Promise<unknown>) => run()),
    sendEvent: vi.fn(),
  };
}

beforeEach(() => {
  mocks.queue.mockReset().mockResolvedValue([ref]);
  mocks.postSlack.mockReset().mockResolvedValue(undefined);
  mocks.invoice.mockReset();
  mocks.contract.mockReset();
});

describe("webhook dispatch worker", () => {
  it("rejects malformed or spoofed summaries and unrecognized events before fan-out", async () => {
    const { dispatchWebhookEvent } = await import("./dispatch");
    const { buildWebhookEvent } =
      await import("@/features/webhooks/server/events");
    const event = buildWebhookEvent({
      orgId,
      entityId,
      type: "file.approved",
      occurredAt,
    });
    const step = workerStep();
    for (const data of [
      { ...event, summary: "untrusted" },
      { ...event, type: "invoice.sent" },
    ]) {
      await expect(dispatchWebhookEvent(data, step)).resolves.toEqual({
        skipped: "invalid_payload",
      });
    }
    expect(step.run).not.toHaveBeenCalled();
    expect(mocks.queue).not.toHaveBeenCalled();
    expect(mocks.postSlack).not.toHaveBeenCalled();
  });

  it.each([
    { status: "paid", intentId: "pi_original", slack: "skipped" },
    { status: "sent", intentId: "pi_replaced", slack: "skipped" },
    { status: "sent", intentId: "pi_original", slack: "sent" },
  ])(
    "keeps historical fan-out when the current invoice is %o",
    async ({ status, intentId, slack }) => {
      const { dispatchWebhookEvent } = await import("./dispatch");
      const { buildWebhookEvent } =
        await import("@/features/webhooks/server/events");
      mocks.invoice.mockResolvedValue([{ status, intentId }]);
      const event = buildWebhookEvent({
        orgId,
        entityId,
        occurredAt,
        type: "invoice.payment_failed",
      });
      const step = workerStep();
      await expect(
        dispatchWebhookEvent(
          { ...event, slackPaymentIntentId: "pi_original" },
          step,
        ),
      ).resolves.toEqual({
        queued: 1,
        slack,
      });
      expect(mocks.invoice).toHaveBeenCalledWith([entityId, orgId]);
      expect(mocks.postSlack).toHaveBeenCalledTimes(slack === "sent" ? 1 : 0);
      expect(mocks.queue).toHaveBeenCalledExactlyOnceWith(event);
      expect(step.sendEvent).toHaveBeenCalledExactlyOnceWith(
        "send-deliveries-0",
        [{ name: "webhooks/deliver", data: ref }],
      );
    },
  );

  it("only fans out delivery rows newly inserted by the deduplicating queue", async () => {
    const { dispatchWebhookEvent } = await import("./dispatch");
    const { buildWebhookEvent } =
      await import("@/features/webhooks/server/events");
    const event = buildWebhookEvent({
      orgId,
      entityId,
      type: "file.approved",
      occurredAt,
    });
    mocks.queue.mockResolvedValueOnce([ref]).mockResolvedValueOnce([]);
    const step = workerStep();
    await expect(dispatchWebhookEvent(event, step)).resolves.toMatchObject({
      queued: 1,
    });
    await expect(dispatchWebhookEvent(event, step)).resolves.toMatchObject({
      queued: 0,
    });
    expect(step.sendEvent).toHaveBeenCalledExactlyOnceWith(
      "send-deliveries-0",
      [{ name: "webhooks/deliver", data: ref }],
    );
  });

  it("recovers a signed contract event using its committed timestamp and deduplication key", async () => {
    await import("./dispatch");
    const handler = mocks.register.mock.calls.find(
      ([, trigger]) => trigger.event === "contracts/signed",
    )?.[2];
    const event = { data: { orgId, contractId: entityId } };
    const step = workerStep();
    mocks.contract.mockResolvedValueOnce(undefined);
    await expect(handler({ event, step })).resolves.toEqual({
      skipped: "contract_not_signed",
    });
    expect(step.sendEvent).not.toHaveBeenCalled();

    mocks.contract.mockResolvedValue({ signedAt: new Date(occurredAt) });
    await expect(handler({ event, step })).resolves.toEqual({ ok: true });
    await expect(handler({ event, step })).resolves.toEqual({ ok: true });
    const where: SQL = mocks.contract.mock.calls[0]?.[0].where;
    expect(new PgDialect().sqlToQuery(where).params).toEqual([
      entityId,
      orgId,
      "signed",
    ]);
    expect(step.sendEvent).toHaveBeenCalledTimes(2);
    const [name, queued] = step.sendEvent.mock.calls[0]!;
    expect(name).toBe("emit-contract-webhook");
    expect(queued).toMatchObject({
      name: "webhooks/event",
      data: { type: "contract.signed", orgId, entityId, occurredAt },
    });
    expect(queued.id).toBe(`${orgId}:${queued.data.id}`);
    expect(step.sendEvent.mock.calls[1]).toEqual([name, queued]);
  });
});
