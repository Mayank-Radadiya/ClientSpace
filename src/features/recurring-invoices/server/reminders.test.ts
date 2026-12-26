import { readFileSync } from "node:fs";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  hasPostgres18,
  isolationPool as sql,
  startIsolationDatabase,
  stopIsolationDatabase,
} from "../../../../tests/isolation/database";
import {
  a,
  b,
  seedIsolationFixtures,
} from "../../../../tests/isolation/fixtures";
import {
  become,
  integrations,
  resetRuntime,
} from "../../../../tests/isolation/runtime";
import { dispatchReminder, findReminderCandidates } from "./reminders";
import { recurringInvoicesRouter } from "./router";

const rpc = recurringInvoicesRouter.createCaller({
  orgId: a.id,
  userId: a.owner,
  role: "owner",
  availableOrgs: [],
});
const today = "2025-06-12";
const candidate = {
  orgId: a.id,
  invoiceId: a.invoice,
  stage: "due_soon_3d",
  today,
} as const;

describe.runIf(hasPostgres18)(
  "invoice payment reminders under PostgreSQL RLS",
  () => {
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
      await sql`DELETE FROM invoice_reminder_logs`;
      await sql`DELETE FROM bounced_emails`;
      await sql`UPDATE clients SET email = 'Billing@customer.test', status = 'active', lifecycle_status = 'active' WHERE id = ${a.client}`;
      await sql`UPDATE invoices SET status = 'sent', due_date = '2025-06-15' WHERE id = ${a.invoice}`;
    });

    it.each([
      ["2025-06-15", "due_soon_3d"],
      ["2025-06-12", "due_today"],
      ["2025-06-05", "overdue_7d"],
      ["2025-05-29", "overdue_14d"],
    ])("selects the due-date stage for %s", async (due, stage) => {
      await sql`UPDATE invoices SET due_date = ${due} WHERE id = ${a.invoice}`;
      await expect(findReminderCandidates(today)).resolves.toEqual([
        { ...candidate, stage },
      ]);
    });

    it.each(["paid", "draft"])(
      "never targets an invoice with status %s",
      async (status) => {
        await sql`UPDATE invoices SET status = ${status} WHERE id = ${a.invoice}`;
        await expect(findReminderCandidates(today)).resolves.toEqual([]);
        await dispatchReminder(candidate);
        expect(integrations.send).not.toHaveBeenCalled();
      },
    );

    it("leaves the stage available when the Resend API key is missing", async () => {
      vi.stubEnv("RESEND_API_KEY", undefined);
      await expect(dispatchReminder(candidate)).rejects.toThrow(/configured/i);
      expect(integrations.send).not.toHaveBeenCalled();
      await expect(sql`SELECT id FROM invoice_reminder_logs`).resolves.toEqual(
        [],
      );

      vi.stubEnv("RESEND_API_KEY", "re_isolation");
      await expect(dispatchReminder(candidate)).resolves.toBe(true);
      expect(integrations.send).toHaveBeenCalledOnce();
    });

    it("does not send if the invoice becomes paid after the claim", async () => {
      await sql.unsafe(`
      CREATE FUNCTION pay_before_reminder() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        UPDATE invoices SET status = 'paid' WHERE id = NEW.invoice_id;
        RETURN NEW;
      END;
      $$;
      CREATE TRIGGER pay_before_reminder AFTER INSERT ON invoice_reminder_logs
      FOR EACH ROW EXECUTE FUNCTION pay_before_reminder();
    `);
      try {
        await dispatchReminder(candidate);
      } finally {
        await sql.unsafe("DROP FUNCTION pay_before_reminder() CASCADE");
      }
      expect(integrations.send).not.toHaveBeenCalled();
      await expect(rpc.listReminderHistory({})).resolves.toMatchObject({
        reminders: [],
      });
    });

    it("sends a reminder stage once across concurrent claims and dispatch retries", async () => {
      await Promise.all([
        dispatchReminder(candidate),
        dispatchReminder(candidate),
      ]);
      await dispatchReminder(candidate);
      expect(integrations.send).toHaveBeenCalledOnce();
      expect(integrations.send.mock.calls[0]?.[0]).toMatchObject({
        to: "billing@customer.test",
        text: expect.stringContaining(
          `/switch-org/open?orgId=${a.id}&next=%2Fportal%2Finvoices%2F${a.invoice}`,
        ),
      });
      await expect(rpc.listReminderHistory({})).resolves.toMatchObject({
        reminders: [
          {
            reminderType: "due_soon_3d",
            recipientEmail: "billing@customer.test",
          },
        ],
      });
      become(b.admin, b.id);
      await expect(rpc.listReminderHistory({})).resolves.toMatchObject({
        reminders: [],
      });
    });

    it("keeps an uncertain delivery out of history and never retries the provider call", async () => {
      integrations.send.mockRejectedValueOnce(
        new Error("Connection interrupted"),
      );
      await expect(dispatchReminder(candidate)).rejects.toThrow();
      await dispatchReminder(candidate);
      expect(integrations.send).toHaveBeenCalledOnce();
      await expect(rpc.listReminderHistory({})).resolves.toMatchObject({
        reminders: [],
      });
    });

    it("rechecks permanent bounces immediately before delivering", async () => {
      await expect(findReminderCandidates(today)).resolves.toEqual([candidate]);
      await sql`INSERT INTO bounced_emails (email, bounce_type) VALUES ('billing@customer.test', 'permanent')`;
      await dispatchReminder(candidate);
      expect(integrations.send).not.toHaveBeenCalled();
    });

    it.each([
      ["revoked", "active"],
      ["active", "archived"],
    ])(
      "skips clients with status %s and lifecycle %s",
      async (status, lifecycle) => {
        await sql`UPDATE clients SET status = ${status}, lifecycle_status = ${lifecycle} WHERE id = ${a.client}`;
        await dispatchReminder(candidate);
        expect(integrations.send).not.toHaveBeenCalled();
      },
    );
  },
);
