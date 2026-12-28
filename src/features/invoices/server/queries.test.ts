import { beforeEach, expect, it, vi } from "vitest";
import { getProjectFinancialsCached } from "./queries";

const { readGroups } = vi.hoisted(() => ({ readGroups: vi.fn() }));

vi.mock("@/db/tenantReferences", () => ({
  getActiveOrgRole: () => "owner",
}));
vi.mock("@/db/createDrizzleClient", () => ({
  withRLS: (_: unknown, run: (tx: unknown) => unknown) =>
    run({
      select: () => ({
        from: () => ({
          where: () => ({ groupBy: () => ({ orderBy: readGroups }) }),
        }),
      }),
    }),
}));

beforeEach(() => readGroups.mockReset());

it("returns numeric totals to existing single-currency callers", async () => {
  readGroups.mockResolvedValue([
    {
      currency: "EUR",
      totalBilled: "800",
      totalPaid: "300",
      outstanding: "500",
      overdueAmount: "500",
      invoiceCount: "2",
    },
  ]);

  expect(await getProjectFinancialsCached("org", "user", "project")).toEqual({
    totalBilled: 800,
    totalPaid: 300,
    outstanding: 500,
    overdueAmount: 500,
    invoiceCount: 2,
    summaries: [
      {
        currency: "EUR",
        totalBilled: 800,
        totalPaid: 300,
        outstanding: 500,
        overdueAmount: 500,
        invoiceCount: 2,
      },
    ],
  });
});

it("preserves zero totals for projects without visible invoices", async () => {
  readGroups.mockResolvedValue([]);

  expect(await getProjectFinancialsCached("org", "user", "project")).toEqual({
    totalBilled: 0,
    totalPaid: 0,
    outstanding: 0,
    overdueAmount: 0,
    invoiceCount: 0,
    summaries: [],
  });
});
