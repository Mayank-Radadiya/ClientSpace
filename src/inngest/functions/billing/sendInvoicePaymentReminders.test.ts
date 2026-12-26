import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { deliverInvoicePaymentReminder } from "./sendInvoicePaymentReminders";

const mocks = vi.hoisted(() => ({ dispatch: vi.fn() }));
vi.mock("@/inngest/client", () => ({
  inngest: {
    createFunction: (_config: unknown, _trigger: unknown, handler: unknown) =>
      handler,
  },
}));
vi.mock("@/features/recurring-invoices/server/reminders", () => ({
  dispatchReminder: mocks.dispatch,
}));
const run = deliverInvoicePaymentReminder as unknown as (context: {
  event: {
    data: { orgId: string; invoiceId: string; stage: string; today: string };
  };
  step: {
    run: (_name: string, work: () => Promise<unknown>) => Promise<unknown>;
  };
}) => Promise<unknown>;
const context = {
  event: {
    data: {
      orgId: "11111111-1111-4111-8111-111111111111",
      invoiceId: "22222222-2222-4222-8222-222222222222",
      stage: "due_today",
      today: "2025-06-12",
    },
  },
  step: { run: async (_name: string, work: () => Promise<unknown>) => work() },
};
beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2025-06-12T12:00:00Z"));
});
afterEach(() => vi.useRealTimers());
it("throws inside the delivery step so definite failures are retried by Inngest", async () => {
  mocks.dispatch.mockResolvedValue("retryable_failure");
  await expect(run(context)).rejects.toThrow(/not accepted/i);
});
it.each(["sent", "skipped", "unknown"])(
  "returns %s without triggering an automatic retry",
  async (status) => {
    mocks.dispatch.mockResolvedValue(status);
    await expect(run(context)).resolves.toBe(status);
  },
);
