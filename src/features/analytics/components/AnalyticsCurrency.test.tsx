// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { RevenueChart } from "./RevenueChart";
import { StatsCards } from "./StatsCards";

vi.mock("@/trpc/client", () => ({
  trpc: {
    analytics: {
      getDashboardStats: {
        useQuery: () => ({
          data: {
            revenueByCurrency: [
              { currency: "EUR", amountCents: 10000 },
              { currency: "USD", amountCents: 10000 },
            ],
            outstandingByCurrency: [
              { currency: "EUR", amountCents: 5000 },
              { currency: "USD", amountCents: 2200 },
            ],
            activeProjects: 1,
            activeClients: 1,
          },
        }),
      },
      getRevenueChart: {
        useQuery: () => ({
          data: [
            {
              month: "Dec 2026",
              monthKey: "2026-12",
              currency: "USD",
              amountCents: 0,
            },
            {
              month: "Dec 2026",
              monthKey: "2026-12",
              currency: "EUR",
              amountCents: 0,
            },
          ],
        }),
      },
    },
  },
}));

it("shows each currency in paid and outstanding cards and allows selecting a chart currency", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  const root = createRoot(container);
  try {
    await act(() =>
      root.render(
        <>
          <StatsCards />
          <RevenueChart />
        </>,
      ),
    );
    const metrics = container.querySelector(
      '[aria-label="Workspace metrics"]',
    )?.textContent;
    for (const label of [
      "EUR 100.00",
      "USD 100.00",
      "EUR 50.00",
      "USD 22.00",
    ]) {
      expect(metrics?.replaceAll("\u00a0", " ")).toContain(label);
    }
    expect(metrics).not.toContain("200.00");
    const currency = container.querySelector<HTMLSelectElement>(
      'select[aria-label="Revenue currency"]',
    )!;
    expect(currency.value).toBe("EUR");
    expect(container.textContent?.replaceAll("\u00a0", " ")).toContain(
      "EUR 0.00",
    );
    await act(() => {
      currency.value = "USD";
      currency.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(container.textContent?.replaceAll("\u00a0", " ")).toContain(
      "USD 0.00",
    );
  } finally {
    await act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
