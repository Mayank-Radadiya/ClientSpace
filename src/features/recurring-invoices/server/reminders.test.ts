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
      await expect(dispatchReminder(candidate)).resolves.toBe("sent");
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

    it.each(["Connection interrupted", "Timeout"])(
      "keeps %s out of history and never retries the provider call",
      async (message) => {
        integrations.send.mockRejectedValueOnce(new Error(message));
        await expect(dispatchReminder(candidate)).resolves.toBe("unknown");
        await expect(dispatchReminder(candidate)).resolves.toBe("unknown");
        expect(integrations.send).toHaveBeenCalledOnce();
        await expect(rpc.listReminderHistory({})).resolves.toMatchObject({
          reminders: [],
        });
        await expect(
          sql`SELECT reminder_type FROM invoice_reminder_logs ORDER BY reminder_type`,
        ).resolves.toEqual([
          { reminder_type: "claim:due_soon_3d" },
          { reminder_type: "unknown:due_soon_3d:1" },
        ]);
      },
    );

    it.each([400, 401, 403, 422, 429])(
      "retries a definite %s rejection with the same key and records only the accepted receipt",
      async (statusCode) => {
        integrations.send.mockResolvedValueOnce({
          data: null,
          error: {
            name: "rate_limit_exceeded",
            message: "provider detail",
            statusCode,
          },
        });
        await expect(dispatchReminder(candidate)).resolves.toBe(
          "retryable_failure",
        );
        await expect(rpc.listReminderHistory({})).resolves.toMatchObject({
          reminders: [],
        });
        await expect(dispatchReminder(candidate)).resolves.toBe("sent");
        expect(integrations.send).toHaveBeenCalledTimes(2);
        for (const call of integrations.send.mock.calls)
          expect(call[1]).toEqual({
            idempotencyKey: `payment-reminder/${a.invoice}/due_soon_3d`,
          });
        await expect(rpc.listReminderHistory({})).resolves.toMatchObject({
          reminders: [{ reminderType: "due_soon_3d" }],
        });
      },
    );

    it("stops after three definite rejections", async () => {
      integrations.send.mockResolvedValue({
        data: null,
        error: {
          name: "rate_limit_exceeded",
          message: "limited",
          statusCode: 429,
        },
      });
      await expect(dispatchReminder(candidate)).resolves.toBe(
        "retryable_failure",
      );
      await expect(dispatchReminder(candidate)).resolves.toBe(
        "retryable_failure",
      );
      await expect(dispatchReminder(candidate)).resolves.toBe("skipped");
      await expect(dispatchReminder(candidate)).resolves.toBe("skipped");
      expect(integrations.send).toHaveBeenCalledTimes(3);
    });

    it("reserves only one provider call across concurrent definite-failure retries", async () => {
      integrations.send.mockResolvedValueOnce({
        data: null,
        error: {
          name: "rate_limit_exceeded",
          message: "limited",
          statusCode: 429,
        },
      });
      await expect(dispatchReminder(candidate)).resolves.toBe(
        "retryable_failure",
      );
      const results = await Promise.all([
        dispatchReminder(candidate),
        dispatchReminder(candidate),
        dispatchReminder(candidate),
      ]);
      expect(results.filter((status) => status === "sent")).toHaveLength(1);
      expect(integrations.send).toHaveBeenCalledTimes(2);
      await expect(rpc.listReminderHistory({})).resolves.toMatchObject({
        reminders: [{ reminderType: "due_soon_3d" }],
      });
    });

    it("does not retry a rejection outside the initial 24 hour window", async () => {
      await sql`INSERT INTO invoice_reminder_logs (org_id, invoice_id, reminder_type, recipient_email, sent_at) VALUES
        (${a.id}, ${a.invoice}, 'claim:due_soon_3d', 'billing@customer.test', now() - interval '24 hours'),
        (${a.id}, ${a.invoice}, 'failed:due_soon_3d:1', 'billing@customer.test', now() - interval '23 hours')`;
      await expect(dispatchReminder(candidate)).resolves.toBe("skipped");
      expect(integrations.send).not.toHaveBeenCalled();
    });

    it.each(["paid", "recipient changed"])(
      "rechecks %s before a definite-failure retry",
      async (change) => {
        integrations.send.mockResolvedValueOnce({
          data: null,
          error: {
            name: "rate_limit_exceeded",
            message: "limited",
            statusCode: 429,
          },
        });
        await expect(dispatchReminder(candidate)).resolves.toBe(
          "retryable_failure",
        );
        if (change === "paid")
          await sql`UPDATE invoices SET status = 'paid' WHERE id = ${a.invoice}`;
        else
          await sql`UPDATE clients SET email = 'changed@customer.test' WHERE id = ${a.client}`;
        await expect(dispatchReminder(candidate)).resolves.toBe("skipped");
        expect(integrations.send).toHaveBeenCalledOnce();
      },
    );

    it("suppresses a committed claim left by a process crash", async () => {
      await sql`INSERT INTO invoice_reminder_logs (org_id, invoice_id, reminder_type, recipient_email) VALUES (${a.id}, ${a.invoice}, 'claim:due_soon_3d', 'billing@customer.test')`;
      await expect(dispatchReminder(candidate)).resolves.toBe("unknown");
      expect(integrations.send).not.toHaveBeenCalled();
    });

    it.each([500, 503])(
      "suppresses an unknown provider %s outcome",
      async (statusCode) => {
        integrations.send.mockResolvedValueOnce({
          data: null,
          error: {
            name: "application_error",
            message: "provider detail",
            statusCode,
          },
        });
        await expect(dispatchReminder(candidate)).resolves.toBe("unknown");
        await expect(dispatchReminder(candidate)).resolves.toBe("unknown");
        expect(integrations.send).toHaveBeenCalledOnce();
      },
    );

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
