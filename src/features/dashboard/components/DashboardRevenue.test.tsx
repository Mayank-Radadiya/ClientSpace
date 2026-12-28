import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { DashboardRevenue } from "./DashboardRevenue";

const { useRevenueQuery } = vi.hoisted(() => ({ useRevenueQuery: vi.fn() }));

vi.mock("@/trpc/client", () => ({
  trpc: { analytics: { getRevenueChart: { useQuery: useRevenueQuery } } },
}));

vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }: { children: ReactNode }) => children,
  BarChart: ({ data, children }: { data: unknown[]; children: ReactNode }) => (
    <div data-chart="bar" data-months={data.length}>
      {children}
    </div>
  ),
  Bar: ({ radius }: { radius: number[] }) => (
    <span data-radii={radius.join(",")} />
  ),
  CartesianGrid: () => null,
  Tooltip: () => null,
  XAxis: () => null,
  YAxis: () => null,
}));

it.each([1, 2, 12])("uses capsule bars for %i recorded months", (months) => {
  useRevenueQuery.mockReturnValue({
    data: Array.from({ length: months }, (_, index) => {
      const month = String(index + 1).padStart(2, "0");
      return {
        monthKey: `2026-${month}`,
        month,
        amountCents: (index + 1) * 5000,
        currency: "USD",
      };
    }),
  });

  const html = renderToStaticMarkup(<DashboardRevenue />);
  expect(html).toContain(`data-chart="bar" data-months="${months}"`);
  expect(html).toContain('data-radii="14,14,14,14"');
});
