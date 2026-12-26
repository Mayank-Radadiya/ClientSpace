import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  hasPostgres18,
  isolationPool as sql,
  startIsolationDatabase,
  stopIsolationDatabase,
} from "../../../../tests/isolation/database";
import {
  a,
  b,
  secondaryProject,
  seedIsolationFixtures,
} from "../../../../tests/isolation/fixtures";
import {
  become,
  integrations,
  resetRuntime,
} from "../../../../tests/isolation/runtime";
import { recurringInvoicesRouter } from "./router";
import { issueOccurrence, sendRecurringInvoice } from "./invoice-occurrence";

const rpc = recurringInvoicesRouter.createCaller({
  orgId: b.id,
  userId: b.owner,
  role: "owner",
  availableOrgs: [],
});
const now = new Date("2025-01-31T09:00:00Z");
const scheduleInput = {
  title: "Monthly maintenance",
  cadence: "monthly",
  intervalCount: 1,
  nextRunAt: now.toISOString(),
  dueDays: 15,
  clientId: a.client,
  projectId: a.project,
  currency: "USD",
  taxRateBp: 750,
  notes: null,
  autoSend: false,
  lineItems: [
    { description: "Maintenance", quantity: 1.25, unitPriceCents: 50 },
  ],
} as const;
const schedule = (overrides = {}) =>
  rpc.createSchedule({
    ...scheduleInput,
    lineItems: [...scheduleInput.lineItems],
    ...overrides,
  });

describe.runIf(hasPostgres18)("recurring invoices under PostgreSQL RLS", () => {
  beforeAll(async () => {
    await startIsolationDatabase();
    const connection = await sql.reserve();
    try {
      await connection.unsafe(
        readFileSync(
          new URL(
            "../../../../supabase/migrations/phase13-p4-features-rls.sql",
            import.meta.url,
          ),
          "utf8",
        ),
      );
    } finally {
      connection.release();
    }
    await seedIsolationFixtures();
  }, 30_000);
  afterAll(stopIsolationDatabase);
  beforeEach(async () => {
    resetRuntime();
    become(a.owner);
    await sql`DELETE FROM recurring_invoice_schedules`;
    await sql`DELETE FROM invoices WHERE org_id = ${a.id} AND id <> ${a.invoice}`;
    await sql`UPDATE organizations SET next_invoice_number = 4501 WHERE id = ${a.id}`;
    await sql`UPDATE clients SET status = 'active', lifecycle_status = 'active' WHERE id = ${a.client}`;
  });

  it.each([a.owner, a.admin])(
    "lets manager %s manage schedules in their active workspace",
    async (user) => {
      become(user);
      const created = await schedule();
      expect(await rpc.listSchedules({})).toMatchObject({
        schedules: [{ id: created.id, active: true }],
      });
      const edited = await rpc.updateSchedule({
        ...scheduleInput,
        lineItems: [...scheduleInput.lineItems],
        id: created.id,
        title: "Updated",
      });
      expect(edited.title).toBe("Updated");
      await rpc.toggleActive({ id: created.id, active: false });
      expect(await rpc.listSchedules({})).toMatchObject({
        schedules: [{ id: created.id, active: false }],
      });
      await rpc.deleteSchedule({ id: created.id });
      expect(await rpc.listSchedules({})).toMatchObject({ schedules: [] });
    },
  );

  it.each([a.member, a.clientUser])(
    "denies schedule reads and writes to %s",
    async (user) => {
      become(user);
      await expect(rpc.listSchedules({})).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      await expect(schedule()).rejects.toMatchObject({ code: "FORBIDDEN" });
    },
  );

  it("rejects a stale admin role", async () => {
    become(a.admin);
    await sql`UPDATE org_memberships SET role = 'member' WHERE org_id = ${a.id} AND user_id = ${a.admin}`;
    try {
      await expect(schedule()).rejects.toMatchObject({ code: "FORBIDDEN" });
    } finally {
      await sql`UPDATE org_memberships SET role = 'admin' WHERE org_id = ${a.id} AND user_id = ${a.admin}`;
    }
  });

  it.each([{ clientId: b.client }, { projectId: b.project }])(
    "rejects foreign references %j",
    async (references) => {
      await expect(schedule(references)).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
    },
  );

  it("rejects a project owned by another client in the same organization", async () => {
    become(b.owner, b.id);
    await expect(
      schedule({ clientId: b.client, projectId: secondaryProject }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("rejects cent overflow before saving the schedule", async () => {
    await expect(
      schedule({
        lineItems: [
          {
            description: "Maintenance",
            quantity: 2,
            unitPriceCents: 2147483647,
          },
        ],
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("previews without issuing and queues the same occurrence as cron", async () => {
    const { id } = await schedule();
    const run = { id, nextRunAt: scheduleInput.nextRunAt };
    expect(await rpc.runNow({ ...run, preview: true })).toMatchObject({
      total: 68,
    });
    expect(integrations.send).not.toHaveBeenCalled();
    await rpc.runNow({ ...run, preview: false });
    const [event] = integrations.send.mock.calls[0] ?? [];
    expect(event).toMatchObject({
      data: { orgId: a.id, scheduleId: id, nextRunAt: run.nextRunAt },
    });
    await expect(
      sql`SELECT number FROM invoices WHERE org_id = ${a.id}`,
    ).resolves.toEqual([{ number: 1 }]);
  });

  it("issues one invoice for concurrent and retried cron invocations against the shared counter", async () => {
    const { id } = await schedule();
    const occurrence = {
      orgId: a.id,
      scheduleId: id,
      nextRunAt: scheduleInput.nextRunAt,
    };
    const [first, second] = await Promise.all([
      issueOccurrence(occurrence, now),
      issueOccurrence(occurrence, now),
    ]);
    const retry = await issueOccurrence(occurrence, now);
    expect(first).toMatchObject({ invoiceId: expect.any(String) });
    expect(second?.invoiceId).toBe(first?.invoiceId);
    expect(retry?.invoiceId).toBe(first?.invoiceId);
    expect(integrations.revokeCache).toHaveBeenCalledWith(
      `org-${a.id}-invoices`,
      { expire: 0 },
    );
    const rows =
      await sql`SELECT number, status, amount_cents, due_date FROM invoices WHERE org_id = ${a.id} AND id <> ${a.invoice}`;
    expect(rows).toEqual([
      {
        number: 4501,
        status: "draft",
        amount_cents: 68,
        due_date: "2025-02-15",
      },
    ]);
    const [updated] =
      await sql`SELECT extract(epoch FROM next_run_at)::float8 AS next_run_at,
        extract(epoch FROM last_run_at)::float8 AS last_run_at
        FROM recurring_invoice_schedules WHERE id = ${id}`;
    expect(updated).toEqual({
      next_run_at: Date.parse("2025-02-28T09:00:00Z") / 1000,
      last_run_at: now.getTime() / 1000,
    });
  });

  it("never issues a paused or future occurrence", async () => {
    const { id } = await schedule();
    const occurrence = {
      orgId: a.id,
      scheduleId: id,
      nextRunAt: scheduleInput.nextRunAt,
    };
    await expect(
      issueOccurrence(occurrence, new Date("2025-01-30")),
    ).resolves.toBeNull();
    await rpc.toggleActive({ id, active: false });
    await expect(issueOccurrence(occurrence, now)).resolves.toBeNull();
  });

  it("uses the workspace handoff for eligible auto-send and marks the invoice sent once", async () => {
    const { id } = await schedule({ autoSend: true });
    const occurrence = {
      orgId: a.id,
      scheduleId: id,
      nextRunAt: scheduleInput.nextRunAt,
    };
    const issued = await issueOccurrence(occurrence, now);
    expect(issued).not.toBeNull();
    integrations.revokeCache.mockClear();
    await Promise.all([
      sendRecurringInvoice(occurrence, issued!),
      sendRecurringInvoice(occurrence, issued!),
    ]);
    expect(integrations.send).toHaveBeenCalledOnce();
    expect(integrations.revokeCache).toHaveBeenCalledWith(
      `org-${a.id}-invoice-${issued!.invoiceId}`,
      { expire: 0 },
    );
    const [message] = integrations.send.mock.calls[0] ?? [];
    expect(message.text).toContain(
      `/switch-org/open?orgId=${a.id}&next=%2Fportal%2Finvoices%2F${issued!.invoiceId}`,
    );
    await expect(
      sql`SELECT status FROM invoices WHERE id = ${issued!.invoiceId}`,
    ).resolves.toEqual([{ status: "sent" }]);
  });

  it("leaves the draft untouched when a client becomes archived before delivery", async () => {
    const { id } = await schedule({ autoSend: true });
    const occurrence = {
      orgId: a.id,
      scheduleId: id,
      nextRunAt: scheduleInput.nextRunAt,
    };
    const issued = await issueOccurrence(occurrence, now);
    expect(issued).not.toBeNull();
    await sql`UPDATE clients SET lifecycle_status = 'archived' WHERE id = ${a.client}`;
    await sendRecurringInvoice(occurrence, issued!);
    expect(integrations.send).not.toHaveBeenCalled();
    await expect(
      sql`SELECT status FROM invoices WHERE id = ${issued!.invoiceId}`,
    ).resolves.toEqual([{ status: "draft" }]);
  });
});
