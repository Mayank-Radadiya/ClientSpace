import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { a, seedIsolationFixtures } from "../../../../tests/isolation/fixtures";
import { become, resetRuntime } from "../../../../tests/isolation/runtime";
import {
  hasPostgres18,
  isolationPool as sql,
  startIsolationDatabase,
  stopIsolationDatabase,
} from "../../../../tests/isolation/database";
import { appRouter } from "@/trpc/root";

const rpc = appRouter.createCaller({
  userId: a.owner,
  orgId: a.id,
  role: "owner",
  availableOrgs: [],
});

const eur = { currency: "EUR", amountCents: 10_000 };
const usd = { currency: "USD", amountCents: 10_000 };

describe.skipIf(!hasPostgres18)(
  "workspace financial metrics with real RLS",
  () => {
    beforeAll(async () => {
      await startIsolationDatabase();
      await seedIsolationFixtures();
      resetRuntime();
      become(a.owner, a.id);

      const now = new Date();
      const boundary = (offset: number) =>
        new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1));
      const first = boundary(0).toISOString();
      const next = boundary(1).toISOString();
      const previous = new Date(boundary(0).getTime() - 1).toISOString();

      await sql`UPDATE invoices SET amount_cents = 10000 WHERE id = ${a.invoice}`;
      await sql`INSERT INTO invoices (org_id, project_id, client_id, number, status, currency, amount_cents, paid_at, updated_at) VALUES
      (${a.id}, ${a.project}, ${a.client}, 2, 'paid', 'USD', 10000, ${first}, ${first}),
      (${a.id}, ${a.project}, ${a.client}, 3, 'paid', 'EUR', 10000, ${first}, ${first}),
      (${a.id}, ${a.project}, ${a.client}, 4, 'paid', 'USD', 90000, ${previous}, ${first}),
      (${a.id}, ${a.project}, ${a.client}, 5, 'paid', 'USD', 80000, ${next}, ${first}),
      (${a.id}, ${a.project}, ${a.client}, 6, 'sent', 'EUR', 10000, NULL, ${first})`;

      await sql`UPDATE assets SET created_at = ${first} WHERE id = ${a.asset}`;
      await sql`INSERT INTO assets (org_id, project_id, name, type, created_at, deleted_at) VALUES
      (${a.id}, ${a.project}, 'Deleted file.pdf', 'application/pdf', ${first}, ${first}),
      (${a.id}, ${a.project}, 'Older file.pdf', 'application/pdf', ${previous}, NULL)`;
    }, 30_000);
    afterAll(stopIsolationDatabase);

    it("groups dashboard and analytics totals without adding currencies", async () => {
      await expect(rpc.analytics.getDashboardStats()).resolves.toMatchObject({
        revenueByCurrency: [eur, { ...usd, amountCents: 180_000 }],
        outstandingByCurrency: [eur, usd],
      });
      await expect(rpc.dashboard.getMetrics()).resolves.toMatchObject({
        invoices: { pendingCount: 2, pendingByCurrency: [eur, usd] },
      });
    });

    it("uses the same half-open UTC payment month for totals and chart", async () => {
      const monthKey = new Date().toISOString().slice(0, 7);
      await expect(rpc.dashboard.getMetrics()).resolves.toMatchObject({
        revenue: { byCurrency: [eur, usd] },
      });
      const chart = await rpc.analytics.getRevenueChart();
      expect(chart.filter((row) => row.monthKey === monthKey)).toMatchObject([
        { ...eur, monthKey },
        { ...usd, monthKey },
      ]);
      expect(chart.some((row) => row.monthKey > monthKey)).toBe(false);
    });

    it("excludes deleted files from both inventory counts", async () => {
      await expect(rpc.dashboard.getMetrics()).resolves.toMatchObject({
        files: { total: 2, thisMonth: 1 },
      });
    });

    it("keeps a client's balances and the client-list totals in their original currencies", async () => {
      await expect(rpc.clients.getBootstrap()).resolves.toMatchObject({
        clients: [
          {
            id: a.client,
            outstandingByCurrency: [eur, usd],
            revenueByCurrency: [eur, { ...usd, amountCents: 180_000 }],
          },
        ],
        stats: { outstandingByCurrency: [eur, usd] },
      });
      await expect(
        rpc.clients.getClientById({ clientId: a.client }),
      ).resolves.toMatchObject({
        outstandingByCurrency: [eur, usd],
        revenueByCurrency: [eur, { ...usd, amountCents: 180_000 }],
      });
    });
  },
);
