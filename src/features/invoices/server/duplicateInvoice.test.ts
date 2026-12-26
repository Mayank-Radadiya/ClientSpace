import { readFileSync } from "node:fs";
import type { TransactionSql } from "postgres";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { become, resetRuntime } from "../../../../tests/isolation/runtime";
import {
  hasPostgres18,
  installStorageLock,
  isolationPool as sql,
  startIsolationDatabase,
  stopIsolationDatabase,
} from "../../../../tests/isolation/database";
import {
  a,
  b,
  dualMember,
  secondaryProject,
  seedIsolationFixtures,
} from "../../../../tests/isolation/fixtures";
import { invoicesRouter } from "./invoicesRouter";
import { createInvoiceInDb, deleteInvoicesInDb } from "./mutations";

vi.mock("@/db/requestContext", () => ({
  resolveRequestContext: async () => ({
    orgId: a.id,
    userId: a.owner,
    role: "owner",
  }),
}));

const rpc = invoicesRouter.createCaller({
  orgId: b.id,
  userId: b.owner,
  role: "owner",
  availableOrgs: [],
});

function duplicate(id = a.invoice): Promise<{ id: string }> {
  return rpc.duplicateInvoice({ id });
}

function create() {
  return createInvoiceInDb(a.id, {
    clientId: a.client,
    currency: "USD",
    items: [{ description: "New work", quantity: 1, unitPriceCents: 100 }],
  });
}

const numberingLockKey = `invoice_numbering_${a.id}`;

async function countNumberingWaiters(tx: TransactionSql) {
  const locks = await tx`SELECT pid FROM pg_locks
    WHERE locktype = 'advisory' AND NOT granted
      AND objid::bigint = (hashtext(${numberingLockKey})::bigint & 4294967295)`;
  return locks.length;
}

describe.runIf(hasPostgres18)("invoice writes under PostgreSQL RLS", () => {
  beforeAll(async () => {
    await startIsolationDatabase();
    await installStorageLock();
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
    await sql`DELETE FROM invoices WHERE org_id = ${a.id} AND id <> ${a.invoice}`;
    await sql`DELETE FROM activity_logs WHERE event_type = 'invoice_created'`;
    await sql`DELETE FROM invoice_line_items WHERE invoice_id IN (${a.invoice}, ${b.invoice})`;
    await sql`UPDATE organizations SET next_invoice_number = 1001 WHERE id = ${a.id}`;
    await sql`UPDATE clients SET status = 'active', lifecycle_status = 'active' WHERE id = ${a.client}`;
    await sql`UPDATE invoices SET project_id = ${a.project}, number = 4100, status = 'paid',
      amount_cents = 9000, currency = 'EUR', tax_rate_basis_points = 750, notes = 'Original terms',
      created_at = '2025-01-01T14:00:00Z', due_date = '2025-01-15', paid_at = '2025-01-09',
      stripe_payment_intent_id = 'pi_original', stripe_checkout_session_id = 'cs_original',
      payment_method = 'card', pdf_status = 'ready', pdf_url = 'https://fixture.invalid/invoice.pdf',
      pdf_generated_at = '2025-01-02', pdf_storage_bucket = 'invoices-pdf',
      pdf_storage_key = 'original/invoice.pdf' WHERE id = ${a.invoice}`;
    await sql`INSERT INTO invoice_line_items (invoice_id, description, quantity, unit_price_cents)
      VALUES (${a.invoice}, 'Consulting', 1.13, 50), (${a.invoice}, 'Design', 2.25, 101),
             (${b.invoice}, 'Other organization', 1, 900)`;
  });

  it.each([a.owner, a.admin])(
    "copies an invoice as manager %s",
    async (manager) => {
      become(manager);
      const { id } = await duplicate();
      expect(id).not.toBe(a.invoice);
      const [copy] =
        await sql`SELECT *, timezone('UTC', created_at)::date::text AS issued_date
      FROM invoices WHERE id = ${id}`;
      expect(copy).toMatchObject({
        org_id: a.id,
        client_id: a.client,
        project_id: a.project,
        number: 4101,
        status: "draft",
        currency: "EUR",
        tax_rate_basis_points: 750,
        amount_cents: 304,
        notes: "Original terms",
        paid_at: null,
        stripe_payment_intent_id: null,
        stripe_checkout_session_id: null,
        payment_method: null,
        pdf_status: "pending",
        pdf_url: null,
        pdf_storage_bucket: null,
        pdf_storage_key: null,
        pdf_generated_at: null,
      });
      const today = new Date().toISOString().slice(0, 10);
      expect(copy?.issued_date).toBe(today);
      expect(copy?.due_date).toBe(
        new Date(Date.parse(today) + 14 * 86_400_000)
          .toISOString()
          .slice(0, 10),
      );
      const items =
        await sql`SELECT description, quantity, unit_price_cents FROM invoice_line_items
      WHERE invoice_id = ${id} ORDER BY description`;
      expect(items).toEqual([
        { description: "Consulting", quantity: "1.13", unit_price_cents: 50 },
        { description: "Design", quantity: "2.25", unit_price_cents: 101 },
      ]);
      await expect(
        sql`SELECT status, amount_cents, stripe_payment_intent_id FROM invoices WHERE id = ${a.invoice}`,
      ).resolves.toEqual([
        {
          status: "paid",
          amount_cents: 9000,
          stripe_payment_intent_id: "pi_original",
        },
      ]);
      const [event] =
        await sql`SELECT id, org_id, project_id, actor_id, metadata FROM activity_logs
      WHERE event_type = 'invoice_created'`;
      expect(event).toMatchObject({
        org_id: a.id,
        project_id: a.project,
        actor_id: manager,
        metadata: { event: "invoice.created", invoiceNumber: 4101 },
      });
      await sql.begin(async (tx) => {
        await tx`SET LOCAL ROLE authenticated`;
        await tx`SELECT set_config('request.jwt.claims', ${JSON.stringify({ sub: a.clientUser })}, true)`;
        await expect(
          tx`SELECT id FROM activity_logs WHERE id = ${event!.id}`,
        ).resolves.toEqual([]);
      });
    },
  );

  it.each([a.member, a.clientUser])(
    "denies manager actions for %s",
    async (user) => {
      become(user);
      await expect(duplicate()).rejects.toMatchObject({ code: "FORBIDDEN" });
    },
  );

  it("rechecks cached privileged membership inside the transaction", async () => {
    become(a.admin);
    await sql`UPDATE org_memberships SET role = 'member' WHERE org_id = ${a.id} AND user_id = ${a.admin}`;
    try {
      await expect(duplicate()).rejects.toMatchObject({ code: "FORBIDDEN" });
    } finally {
      await sql`UPDATE org_memberships SET role = 'admin' WHERE org_id = ${a.id} AND user_id = ${a.admin}`;
    }
  });

  it("does not fall back to a different organization when the selected org has no membership", async () => {
    become(a.owner, b.id);
    await expect(duplicate()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("denies a foreign source even if the actor manages that organization too", async () => {
    await sql`UPDATE org_memberships SET role = 'admin' WHERE org_id = ${b.id} AND user_id = ${dualMember}`;
    try {
      become(dualMember, a.id);
      await expect(duplicate(b.invoice)).rejects.toMatchObject({
        code: "NOT_FOUND",
        message: "Invoice not found.",
      });
    } finally {
      await sql`UPDATE org_memberships SET role = 'member' WHERE org_id = ${b.id} AND user_id = ${dualMember}`;
    }
  });

  it.each([
    ["revoked", "active"],
    ["active", "archived"],
  ])(
    "rejects an unavailable client with status %s and lifecycle %s",
    async (status, lifecycle) => {
      await sql`UPDATE clients SET status = ${status}, lifecycle_status = ${lifecycle} WHERE id = ${a.client}`;
      await expect(duplicate()).rejects.toMatchObject({ code: "CONFLICT" });
    },
  );

  it.each(["cross-org", "wrong client"] as const)(
    "rejects a %s project",
    async (kind) => {
      if (kind === "cross-org") {
        await sql`UPDATE invoices SET project_id = ${b.project} WHERE id = ${a.invoice}`;
      } else {
        // Org B has a legacy source linked to a project belonging to another client in B.
        become(b.admin, b.id);
        await sql`UPDATE invoices SET project_id = ${secondaryProject} WHERE id = ${b.invoice}`;
        try {
          await expect(duplicate(b.invoice)).rejects.toMatchObject({
            code: "CONFLICT",
          });
        } finally {
          await sql`UPDATE invoices SET project_id = ${b.project} WHERE id = ${b.invoice}`;
        }
        return;
      }
      await expect(duplicate()).rejects.toMatchObject({ code: "CONFLICT" });
    },
  );

  it.each([null, "2024-12-01"])(
    "copies a source without usable terms (%s)",
    async (sourceDue) => {
      await sql`UPDATE invoices SET project_id = NULL, due_date = ${sourceDue} WHERE id = ${a.invoice}`;
      const { id } = await duplicate();
      const [copy] =
        await sql`SELECT project_id, due_date, due_date - timezone('UTC', created_at)::date AS due_days
          FROM invoices WHERE id = ${id}`;
      expect(copy?.project_id).toBeNull();
      expect(copy?.due_days).toBe(sourceDue ? 14 : null);
      if (!sourceDue) expect(copy?.due_date).toBeNull();
    },
  );

  it("rejects totals above the integer-cent storage limit without claiming a number", async () => {
    await sql`UPDATE invoice_line_items SET unit_price_cents = 2147483647 WHERE invoice_id = ${a.invoice}`;
    await expect(duplicate()).rejects.toMatchObject({
      code: "CONFLICT",
      message: "Adjust the source invoice line items before duplicating it.",
    });
    await expect(
      sql`SELECT next_invoice_number FROM organizations WHERE id = ${a.id}`,
    ).resolves.toEqual([{ next_invoice_number: 1001 }]);
    await expect(
      sql`SELECT number FROM invoices WHERE org_id = ${a.id}`,
    ).resolves.toEqual([{ number: 4100 }]);
  });

  it("never reuses a deleted draft number for duplication or ordinary creation", async () => {
    become(a.admin);
    const first = await duplicate();
    await deleteInvoicesInDb(a.id, [first.id]);
    const second = await duplicate();
    await expect(
      sql`SELECT number FROM invoices WHERE id = ${second.id}`,
    ).resolves.toEqual([{ number: 4102 }]);
    await deleteInvoicesInDb(a.id, [second.id]);

    const created = await create();
    expect(created.number).toBe(4103);
  });

  it.each([
    ["duplication", a.admin, duplicate],
    ["ordinary creation", a.owner, create],
  ] as const)(
    "%s elevates only the org counter and writes the draft as authenticated",
    async (_flow, actor, write) => {
      become(actor);
      await sql.unsafe(`
      CREATE FUNCTION check_invoice_write_role() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF current_user::text <> TG_ARGV[0] OR auth.uid()::text IS DISTINCT FROM TG_ARGV[1]
          OR current_setting('app.current_org_id') IS DISTINCT FROM TG_ARGV[2] THEN
          RAISE EXCEPTION 'Unexpected invoice write role or tenant on %', TG_TABLE_NAME;
        END IF;
        RETURN NEW;
      END;
      $$;
      CREATE TRIGGER assert_counter_role BEFORE UPDATE OF next_invoice_number ON organizations
        FOR EACH ROW EXECUTE FUNCTION check_invoice_write_role('service_role', '${actor}', '${a.id}');
      CREATE TRIGGER assert_invoice_role BEFORE INSERT ON invoices
        FOR EACH ROW EXECUTE FUNCTION check_invoice_write_role('authenticated', '${actor}', '${a.id}');
      CREATE TRIGGER assert_line_item_role BEFORE INSERT ON invoice_line_items
        FOR EACH ROW EXECUTE FUNCTION check_invoice_write_role('authenticated', '${actor}', '${a.id}');
      CREATE TRIGGER assert_activity_role BEFORE INSERT ON activity_logs
        FOR EACH ROW EXECUTE FUNCTION check_invoice_write_role('authenticated', '${actor}', '${a.id}');
    `);
      try {
        await write();
        await expect(
          sql`SELECT id, next_invoice_number FROM organizations ORDER BY id`,
        ).resolves.toEqual([
          { id: a.id, next_invoice_number: 4102 },
          { id: b.id, next_invoice_number: 1001 },
        ]);
      } finally {
        await sql.unsafe("DROP FUNCTION check_invoice_write_role() CASCADE");
      }
    },
  );

  it("rejects ordinary creation when the owner loses membership while waiting for the number lock", async () => {
    let write: Promise<PromiseSettledResult<{ id: string }>[]> | undefined;
    try {
      await sql.begin(async (lock) => {
        await lock`SELECT pg_advisory_xact_lock(hashtext(${numberingLockKey}))`;
        write = Promise.allSettled([create()]);
        await expect.poll(() => countNumberingWaiters(lock)).toBe(1);
        await lock`DELETE FROM org_memberships WHERE org_id = ${a.id} AND user_id = ${a.owner}`;
      });

      expect(await write).toEqual([
        {
          status: "rejected",
          reason: expect.objectContaining({
            message: "Only owners and admins can create invoices.",
          }),
        },
      ]);
      await expect(
        sql`SELECT next_invoice_number FROM organizations WHERE id = ${a.id}`,
      ).resolves.toEqual([{ next_invoice_number: 1001 }]);
      await expect(
        sql`SELECT number FROM invoices WHERE org_id = ${a.id}`,
      ).resolves.toEqual([{ number: 4100 }]);
    } finally {
      await write;
      await sql`INSERT INTO org_memberships (org_id, user_id, role)
        VALUES (${a.id}, ${a.owner}, 'owner') ON CONFLICT DO NOTHING`;
    }
  });

  it("serializes concurrent owner creation and admin duplication with the existing org lock", async () => {
    become(a.admin);
    await sql`INSERT INTO invoices (org_id, client_id, number, status, amount_cents)
      VALUES (${a.id}, ${a.client}, 4300, 'draft', 100),
             (${a.id}, ${a.client}, 4200, 'overdue', 100),
             (${b.id}, ${b.client}, 9999, 'paid', 100)`;
    let writes: Promise<PromiseSettledResult<{ id: string }>[]> | undefined;
    try {
      await sql.begin(async (lock) => {
        await lock`SELECT pg_advisory_xact_lock(hashtext(${numberingLockKey}))`;
        writes = Promise.allSettled([duplicate(), create()]);
        await expect.poll(() => countNumberingWaiters(lock)).toBe(2);
      });
      const outcomes = await writes;
      expect(outcomes).toEqual([
        {
          status: "fulfilled",
          value: expect.objectContaining({ id: expect.any(String) }),
        },
        {
          status: "fulfilled",
          value: expect.objectContaining({ id: expect.any(String) }),
        },
      ]);
      await expect(
        sql`SELECT number FROM invoices WHERE org_id = ${a.id} AND number > 4300 ORDER BY number`,
      ).resolves.toEqual([{ number: 4301 }, { number: 4302 }]);
    } finally {
      await writes;
      await sql`DELETE FROM invoices WHERE org_id = ${b.id} AND number = 9999`;
    }
  });
});
