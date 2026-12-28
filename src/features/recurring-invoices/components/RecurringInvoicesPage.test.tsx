// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { it, vi, expect } from "vitest";
import { RecurringInvoicesPage } from "./RecurringInvoicesPage";

let complete: () => void;
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/trpc/client", () => {
  function mutation(options?: { onSuccess: () => void }) {
    return {
      reset: vi.fn(),
      data: { currency: "USD", total: 1, canRun: true },
      mutate: () => {
        if (options) complete = options.onSuccess;
      },
    };
  }
  return {
    trpc: {
      useUtils: () => ({
        recurringInvoices: { listSchedules: { invalidate: vi.fn() } },
      }),
      recurringInvoices: {
        listSchedules: {
          useQuery: () => ({
            data: {
              schedules: ["First", "Second"].map((title) => ({
                id: title,
                title,
                nextRunAt: "2026-01-01",
                cadence: "monthly",
                intervalCount: 1,
              })),
            },
          }),
        },
        listReminderHistory: { useQuery: () => ({ data: { reminders: [] } }) },
        toggleActive: { useMutation: mutation },
        deleteSchedule: { useMutation: mutation },
        runNow: { useMutation: mutation },
      },
    },
  };
});
it.each([
  ["Delete", "Delete schedule", "Cancel"],
  ["Preview", "Run now", "Close"],
])(
  "ignores stale %s success after opening another schedule",
  async (open, submit, close) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    HTMLDialogElement.prototype.close = function () {
      this.open = false;
      this.dispatchEvent(new Event("close"));
    };
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    const click = async (label: string, index = 0) =>
      act(() =>
        [...container.querySelectorAll("button")]
          .filter((b) => b.textContent === label)
          [index]!.click(),
      );
    try {
      await act(() => root.render(<RecurringInvoicesPage scope="test" />));
      await click(open);
      await click(submit);
      await click(close);
      await click(open, 1);
      await act(() => complete());
      expect(container.querySelector("dialog[open]")?.textContent).toContain(
        "Second",
      );
    } finally {
      await act(() => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);
