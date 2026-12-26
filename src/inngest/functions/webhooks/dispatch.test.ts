import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ queue: vi.fn(), alert: vi.fn() }));
vi.mock("@/inngest/client", () => ({ inngest: { createFunction: vi.fn() } }));
vi.mock("@/features/webhooks/server/deliveries", () => ({
  queueDeliveries: mocks.queue,
}));
vi.mock("@/features/webhooks/server/slack", () => ({
  sendSlackAlert: mocks.alert,
}));

describe("webhook dispatch worker", () => {
  it("rejects malformed or spoofed summaries and unrecognized events before fan-out", async () => {
    const { dispatchWebhookEvent } = await import("./dispatch");
    const { buildWebhookEvent } =
      await import("@/features/webhooks/server/events");
    const event = buildWebhookEvent({
      orgId: "10000000-0000-4000-8000-000000000001",
      entityId: "10000000-0000-4000-8000-000000000002",
      type: "file.approved",
      occurredAt: "2026-07-11T12:00:00.123Z",
    });
    const step = { run: vi.fn(), sendEvent: vi.fn() };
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
    expect(mocks.alert).not.toHaveBeenCalled();
  });
});
