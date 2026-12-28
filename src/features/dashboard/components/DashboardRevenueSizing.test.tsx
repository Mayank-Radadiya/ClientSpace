// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { DashboardRevenue } from "./DashboardRevenue";

vi.mock("@/trpc/client", () => ({
  trpc: {
    analytics: {
      getRevenueChart: {
        useQuery: () => ({
          data: [
            {
              month: "Dec 2026",
              monthKey: "2026-12",
              amountCents: 10000,
              currency: "EUR",
            },
            {
              month: "Dec 2026",
              monthKey: "2026-12",
              amountCents: 20000,
              currency: "USD",
            },
            {
              month: "Nov 2026",
              monthKey: "2026-11",
              amountCents: 10000,
              currency: "USD",
            },
          ],
        }),
      },
    },
  },
}));

it("mounts the real chart without a size warning and responds to viewport and currency changes", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const bounds = vi
    .spyOn(HTMLElement.prototype, "getBoundingClientRect")
    .mockReturnValue(DOMRect.fromRect({ width: 340, height: 208 }));
  let resize: ResizeObserverCallback | undefined;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private callback: ResizeObserverCallback) {}

      observe(target: Element) {
        if (target.classList.contains("recharts-responsive-container")) {
          resize = this.callback;
        }
      }

      disconnect() {}
    },
  );
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(() => root.render(<DashboardRevenue />));
    expect(warn.mock.calls.flat().join(" ")).not.toContain(
      "of chart should be greater than 0",
    );
    const width = () =>
      container.querySelector("svg.recharts-surface")?.getAttribute("width");
    const bars = () =>
      container.querySelectorAll(".recharts-bar-rectangle path");
    expect(width()).toBe("340");
    expect(bars()).toHaveLength(1);
    const currency = container.querySelector<HTMLSelectElement>(
      'select[aria-label="Revenue currency"]',
    )!;
    expect(currency.value).toBe("EUR");
    await act(() => {
      currency.value = "USD";
      currency.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(bars()).toHaveLength(2);
    await act(() =>
      resize?.(
        [
          {
            contentRect: DOMRect.fromRect({ width: 650, height: 208 }),
          } as ResizeObserverEntry,
        ],
        new ResizeObserver(() => {}),
      ),
    );
    expect(width()).toBe("650");
  } finally {
    await act(() => root.unmount());
    container.remove();
    bounds.mockRestore();
    warn.mockRestore();
    vi.unstubAllGlobals();
  }
});
