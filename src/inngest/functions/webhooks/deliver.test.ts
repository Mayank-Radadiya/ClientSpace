import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  registered: vi.fn(),
  attempt: vi.fn(),
  due: vi.fn(),
}));
vi.mock("@/inngest/client", () => ({
  inngest: { createFunction: mocks.registered },
}));
vi.mock("@/features/webhooks/server/deliveries", () => ({
  attemptDelivery: mocks.attempt,
  findDueDeliveries: mocks.due,
}));

describe("webhook delivery worker", () => {
  it("filters invalid queue events before attempting a delivery", async () => {
    const { runDelivery } = await import("./deliver");
    await expect(runDelivery({ id: "bad", orgId: "bad" })).resolves.toEqual({
      skipped: "invalid_payload",
    });
    expect(mocks.attempt).not.toHaveBeenCalled();
  });

  it("returns only the IDs needed to dispatch scheduled deliveries", async () => {
    const { queueDueDeliveries } = await import("./deliver");
    const ref = {
      id: "10000000-0000-4000-8000-000000000001",
      orgId: "10000000-0000-4000-8000-000000000002",
    };
    mocks.due.mockResolvedValue([{ ...ref, attemptCount: 2 }]);
    await expect(queueDueDeliveries()).resolves.toEqual([
      { name: "webhooks/deliver", data: ref },
    ]);
  });
});
