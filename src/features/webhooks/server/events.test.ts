import { afterEach, describe, expect, it, vi } from "vitest";

const { send, after } = vi.hoisted(() => ({ send: vi.fn(), after: vi.fn() }));
vi.mock("@/inngest/client", () => ({ inngest: { send } }));
vi.mock("next/server", () => ({ after }));

const orgId = "10000000-0000-4000-8000-000000000001";
const entityId = "10000000-0000-4000-8000-000000000002";
const occurredAt = "2026-07-11T12:00:00.123Z";
afterEach(() => vi.resetAllMocks());

describe("webhook events", () => {
  it("reconstructs the exact minimal body from a stable event ID", async () => {
    const { buildWebhookEvent, restoreWebhookEvent } = await import("./events");
    const event = buildWebhookEvent({
      orgId,
      entityId,
      occurredAt,
      type: "invoice.payment_failed",
      sourceId: "internal-stripe-reference",
    });
    expect(event).toEqual({
      id: expect.stringMatching(/^v1\./),
      type: "invoice.payment_failed",
      orgId,
      entityId,
      occurredAt,
      summary: "Invoice payment failed",
    });
    expect(event.id).not.toContain("internal-stripe-reference");
    expect(restoreWebhookEvent(orgId, event.type, event.id)).toEqual(event);
    expect(restoreWebhookEvent(orgId, "file.approved", event.id)).toBeNull();
    expect(restoreWebhookEvent(orgId, event.type, "old-event")).toBeNull();
  });

  it("keeps events replayable when a caller supplies uppercase UUIDs", async () => {
    const { buildWebhookEvent, restoreWebhookEvent } = await import("./events");
    const original = "B0000000-0000-4000-8000-00000000000A";
    const event = buildWebhookEvent({
      orgId,
      entityId: original,
      occurredAt,
      type: "file.approved",
    });
    expect(event.entityId).toBe(original.toLowerCase());
    expect(restoreWebhookEvent(orgId, event.type, event.id)).toEqual(event);
  });

  it("schedules the queue send without waiting and handles an unavailable queue", async () => {
    const { scheduleWebhookEvents } = await import("./events");
    send.mockRejectedValue(new Error("private provider detail"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      scheduleWebhookEvents([
        { orgId, entityId, occurredAt, type: "file.approved" },
      ]);
      expect(send).not.toHaveBeenCalled();
      const schedule = after.mock.calls[0]?.[0] as () => Promise<void>;
      await expect(schedule()).resolves.toBeUndefined();
      expect(send).toHaveBeenCalledWith([
        expect.objectContaining({ name: "webhooks/event" }),
      ]);
      expect(log).toHaveBeenCalledExactlyOnceWith(
        "Could not enqueue webhook events",
      );
    } finally {
      log.mockRestore();
    }
  });
});
