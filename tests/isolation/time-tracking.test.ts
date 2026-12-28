import { randomUUID } from "node:crypto";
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
  installStorageLock,
  isolationPool as sql,
  startIsolationDatabase,
  stopIsolationDatabase,
} from "./database";
import { a, b, seedIsolationFixtures } from "./fixtures";
import { become, resetRuntime } from "./runtime";
import { appRouter } from "@/trpc/root";
import { getPortalInvoice } from "@/features/portal/server/invoice-data";
import { GET as getInvoicePdf } from "@/app/api/invoices/[invoiceId]/pdf/route";
import { NextRequest } from "next/server";

const rpc = appRouter.createCaller({
  orgId: b.id,
  userId: b.owner,
  role: "owner",
  availableOrgs: [],
});
const time = rpc.timeTracking;
const values = {
  projectId: a.project,
  milestoneId: a.milestone,
  description: "Implementation",
  entryDate: "2030-01-10",
  durationMinutes: 1,
  hourlyRateCents: 30,
  currency: "USD",
  billable: true,
};
const unassignedProject = randomUUID();
const unassignedMilestone = randomUUID();

describe.runIf(hasPostgres18)("time tracking with PostgreSQL 18 RLS", () => {
  beforeAll(async () => {
    await startIsolationDatabase();
    await seedIsolationFixtures();
    await installStorageLock();
    const connection = await sql.reserve();
    try {
      await connection.unsafe(
        readFileSync(
          new URL(
            "../../supabase/migrations/phase13-p4-features-rls.sql",
            import.meta.url,
          ),
          "utf8",
        ),
      );
    } catch (error) {
      await connection`ROLLBACK`;
      throw error;
    } finally {
      connection.release();
    }
    await sql`INSERT INTO projects (id, org_id, client_id, name, description, deadline)
      VALUES (${unassignedProject}, ${a.id}, ${a.client}, 'Unassigned', 'Fixture', '2030-01-01')`;
    await sql`INSERT INTO milestones (id, org_id, project_id, title, "order")
      VALUES (${unassignedMilestone}, ${a.id}, ${unassignedProject}, 'Unassigned', 1)`;
    await sql.unsafe(`
      CREATE FUNCTION assert_time_billing_writes() RETURNS trigger
      LANGUAGE plpgsql AS $$
      BEGIN
        IF current_user <> 'authenticated' THEN
          RAISE EXCEPTION 'Time billing writes must remain authenticated';
        END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER invoice_caller BEFORE INSERT ON invoices
        FOR EACH ROW EXECUTE FUNCTION assert_time_billing_writes();
      CREATE TRIGGER invoice_line_caller BEFORE INSERT ON invoice_line_items
        FOR EACH ROW EXECUTE FUNCTION assert_time_billing_writes();
      CREATE TRIGGER time_entry_link_caller BEFORE UPDATE OF billed_invoice_id ON time_entries
        FOR EACH ROW WHEN (NEW.billed_invoice_id IS DISTINCT FROM OLD.billed_invoice_id)
        EXECUTE FUNCTION assert_time_billing_writes();
      CREATE FUNCTION reject_fixture_line() RETURNS trigger
      LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.unit_price_cents = 777 THEN
          RAISE EXCEPTION 'Fixture rejects this invoice line';
        END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER reject_fixture_line BEFORE INSERT ON invoice_line_items
        FOR EACH ROW EXECUTE FUNCTION reject_fixture_line();
    `);
  }, 30_000);

  afterAll(stopIsolationDatabase);

  beforeEach(async () => {
    resetRuntime();
    become(a.owner);
    await sql`DELETE FROM time_entries`;
  });

  it("allows assigned members to manage their own entries and hides other entries", async () => {
    const ownerEntry = await time.logEntry(values);
    become(a.member);
    const ownEntry = await time.logEntry(values);
    expect(ownEntry.userId).toBe(a.member);
    await expect(
      time.updateEntry({ ...values, id: ownerEntry.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(time.deleteEntry({ id: ownerEntry.id })).rejects.toMatchObject(
      { code: "NOT_FOUND" },
    );
    await expect(
      time.updateEntry({ ...values, id: ownEntry.id, durationMinutes: 23 }),
    ).resolves.toMatchObject({ durationMinutes: 23 });
    const page = await time.listEntries({ projectId: a.project });
    expect(page.entries.map(({ id }) => id)).toEqual([ownEntry.id]);
    await time.deleteEntry({ id: ownEntry.id });
    expect((await time.listEntries({})).entries).toEqual([]);
  });

  it("denies access to unassigned and cross-organization projects", async () => {
    become(a.member);
    await expect(
      time.getProjectBurn({ projectId: unassignedProject }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      time.logEntry({
        ...values,
        projectId: unassignedProject,
        milestoneId: null,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    become(a.owner);
    await expect(
      time.logEntry({ ...values, projectId: b.project }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("rejects milestones from another project and from another organization", async () => {
    for (const milestoneId of [unassignedMilestone, b.milestone]) {
      await expect(
        time.logEntry({ ...values, milestoneId }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
  });

  it("rejects foreign entries even with a valid local project and entry", async () => {
    const local = await time.logEntry(values);
    become(b.owner, b.id);
    const foreign = await time.logEntry({
      ...values,
      projectId: b.project,
      milestoneId: b.milestone,
    });
    become(a.owner);
    await expect(
      time.convertToInvoice({
        projectId: a.project,
        entryIds: [local.id, foreign.id],
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await time.listEntries({})).entries).toMatchObject([
      { id: local.id, billedInvoiceId: null },
    ]);
  });

  it("prevents team members and owners from mutating billed entries", async () => {
    become(a.member);
    const entry = await time.logEntry(values);
    become(a.owner);
    await time.convertToInvoice({ projectId: a.project, entryIds: [entry.id] });
    for (const [user, code] of [
      [a.member, "NOT_FOUND"],
      [a.owner, "CONFLICT"],
    ] as const) {
      become(user);
      await expect(
        time.updateEntry({ ...values, id: entry.id }),
      ).rejects.toMatchObject({ code });
      await expect(time.deleteEntry({ id: entry.id })).rejects.toMatchObject({
        code,
      });
    }
  });

  it("rejects mixed and non-invoice currencies without linking entries", async () => {
    const usd = await time.logEntry(values);
    const eur = await time.logEntry({ ...values, currency: "EUR" });
    const jpy = await time.logEntry({ ...values, currency: "JPY" });
    for (const entryIds of [[usd.id, eur.id], [jpy.id]]) {
      await expect(
        time.convertToInvoice({ projectId: a.project, entryIds }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    }
    expect((await time.listEntries({ billed: true })).totalCount).toBe(0);
  });

  it("rejects nonbillable time and projects with a revoked client", async () => {
    const nonbillable = await time.logEntry({ ...values, billable: false });
    await expect(
      time.convertToInvoice({
        projectId: a.project,
        entryIds: [nonbillable.id],
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    const billable = await time.logEntry(values);
    await sql`UPDATE clients SET status = 'revoked' WHERE id = ${a.client}`;
    try {
      await expect(
        time.convertToInvoice({
          projectId: a.project,
          entryIds: [billable.id],
        }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    } finally {
      await sql`UPDATE clients SET status = 'active' WHERE id = ${a.client}`;
    }
  });

  it("rounds each line in cents, allocates above live invoice numbers and writes as authenticated", async () => {
    become(a.admin);
    const first = await time.logEntry(values);
    const second = await time.logEntry({
      ...values,
      durationMinutes: 13,
      hourlyRateCents: 12345,
    });
    await sql`UPDATE organizations SET next_invoice_number = 1001 WHERE id = ${a.id}`;
    await sql`UPDATE invoices SET number = 5000 WHERE id = ${a.invoice}`;
    const draft = await time.convertToInvoice({
      projectId: a.project,
      entryIds: [first.id, second.id],
    });
    expect(
      await sql`SELECT number, status, currency, amount_cents, project_id, client_id FROM invoices WHERE id = ${draft.id}`,
    ).toEqual([
      {
        number: 5001,
        status: "draft",
        currency: "USD",
        amount_cents: 2676,
        project_id: a.project,
        client_id: a.client,
      },
    ]);
    expect(
      await sql`SELECT quantity, unit_price_cents FROM invoice_line_items WHERE invoice_id = ${draft.id} ORDER BY unit_price_cents`,
    ).toEqual([
      { quantity: "1.00", unit_price_cents: 1 },
      { quantity: "1.00", unit_price_cents: 2675 },
    ]);
    expect(
      await sql`SELECT next_invoice_number FROM organizations WHERE id = ${a.id}`,
    ).toEqual([{ next_invoice_number: 5002 }]);
  });

  it("keeps converted drafts private and publishes only a client-facing work summary", async () => {
    const description = "Internal escalation notes for this customer";
    const entry = await time.logEntry({ ...values, description });
    const draft = await time.convertToInvoice({
      projectId: a.project,
      entryIds: [entry.id],
    });
    expect((await time.listEntries({ billed: true })).entries).toMatchObject([
      { id: entry.id, description, billedInvoiceId: draft.id },
    ]);
    const session = { userId: a.clientUser, orgId: a.id };
    become(session.userId);
    expect(await rpc.portal.allInvoices()).toEqual([
      expect.objectContaining({ id: a.invoice }),
    ]);
    expect(await getPortalInvoice(session, draft.id)).toEqual({
      invoice: undefined,
    });
    expect(await rpc.invoices.list({ status: "draft" })).toMatchObject({
      items: [],
      counts: { all: 1, draft: 0 },
      totalCount: 0,
      nextCursor: null,
      summaries: [],
    });
    expect(await rpc.invoice.getByProject({ projectId: a.project })).toEqual([
      expect.objectContaining({ id: a.invoice }),
    ]);
    await expect(rpc.invoice.getById({ id: draft.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(
      await rpc.invoices.getProjectFinancials({ projectId: a.project }),
    ).toMatchObject({
      invoiceCount: 1,
      totalBilled: 1200,
    });
    const response = await getInvoicePdf(
      new NextRequest(`https://app.example.test/api/invoices/${draft.id}/pdf`),
      {
        params: Promise.resolve({ invoiceId: draft.id }),
      },
    );
    expect(response.status).toBe(404);
    await expect(
      rpc.portal.createPaymentIntent({ invoiceId: draft.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await sql`UPDATE invoices SET status = 'sent' WHERE id = ${draft.id}`;
    expect(await rpc.portal.allInvoices()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: draft.id, status: "sent" }),
      ]),
    );
    const sent = await getPortalInvoice(session, draft.id);
    expect(sent?.invoice?.lineItems).toMatchObject([
      { description: "Project work (1 min · 2030-01-10)", unitPriceCents: 1 },
    ]);
    expect(JSON.stringify(sent)).not.toContain(description);
  });

  it("returns time to unbilled and billable when an admin discards the draft", async () => {
    const entry = await time.logEntry(values);
    const draft = await time.convertToInvoice({
      projectId: a.project,
      entryIds: [entry.id],
    });
    become(a.member);
    await expect(
      rpc.invoices.delete({ invoiceIds: [draft.id] }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    become(a.admin);
    await expect(
      rpc.invoices.delete({ invoiceIds: [draft.id] }),
    ).resolves.toEqual([draft]);
    expect(
      (await time.listEntries({ billed: false, billable: true })).entries,
    ).toMatchObject([{ id: entry.id, billedInvoiceId: null, billable: true }]);
    expect(
      await sql`SELECT id FROM invoice_line_items WHERE invoice_id = ${draft.id}`,
    ).toEqual([]);
    const replacement = await time.convertToInvoice({
      projectId: a.project,
      entryIds: [entry.id],
    });
    expect(replacement.id).not.toBe(draft.id);
  });

  it("keeps time linked after its invoice has been sent", async () => {
    const entry = await time.logEntry(values);
    const sent = await time.convertToInvoice({
      projectId: a.project,
      entryIds: [entry.id],
    });
    await sql`UPDATE invoices SET status = 'sent' WHERE id = ${sent.id}`;
    await expect(
      rpc.invoices.delete({ invoiceIds: [sent.id] }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect((await time.listEntries({ billed: true })).entries).toMatchObject([
      { id: entry.id, billedInvoiceId: sent.id },
    ]);
  });

  it("rejects 51 entries before claiming a number or linking time", async () => {
    const entries = await sql`INSERT INTO time_entries
      (org_id, project_id, user_id, description, duration_minutes, hourly_rate_cents, currency, entry_date)
      SELECT ${a.id}, ${a.project}, ${a.owner}, 'Billable test entry', 60, 150, 'USD', '2030-01-10'
      FROM generate_series(1, 51) RETURNING id`;
    const before =
      await sql`SELECT next_invoice_number FROM organizations WHERE id = ${a.id}`;
    await expect(
      time.convertToInvoice({
        projectId: a.project,
        entryIds: entries.map(({ id }) => id),
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect((await time.listEntries({ billed: true })).totalCount).toBe(0);
    expect(
      await sql`SELECT next_invoice_number FROM organizations WHERE id = ${a.id}`,
    ).toEqual(before);
  });

  it.each([0, 29])(
    "rejects a rounded zero-cent line at a rate of %s cents without side effects",
    async (hourlyRateCents) => {
      const positive = await time.logEntry(values);
      const zero = await time.logEntry({ ...values, hourlyRateCents });
      const before =
        await sql`SELECT next_invoice_number FROM organizations WHERE id = ${a.id}`;
      await expect(
        time.convertToInvoice({
          projectId: a.project,
          entryIds: [positive.id, zero.id],
        }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      expect((await time.listEntries({ billed: true })).totalCount).toBe(0);
      expect(
        await sql`SELECT next_invoice_number FROM organizations WHERE id = ${a.id}`,
      ).toEqual(before);
    },
  );

  it("shows members only their own unbilled time without the project budget", async () => {
    await time.updateBudget({ projectId: a.project, budgetMinutes: 120 });
    await time.logEntry({ ...values, durationMinutes: 60 });
    become(a.member);
    await time.logEntry({ ...values, durationMinutes: 15 });
    expect(await time.getProjectBurn({ projectId: a.project })).toMatchObject({
      budgetMinutes: null,
      loggedMinutes: 15,
      billableMinutes: 15,
    });
    become(a.admin);
    expect(await time.getProjectBurn({ projectId: a.project })).toMatchObject({
      budgetMinutes: 120,
      loggedMinutes: 75,
      billableMinutes: 75,
    });
  });

  it("cannot switch to the service role from a database session limited to authenticated", async () => {
    await expect(
      sql.begin(async (tx) => {
        await tx`SET LOCAL SESSION AUTHORIZATION authenticated`;
        await tx`SELECT set_config('role', 'service_role', true)`;
      }),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("rolls back the invoice and counter when a line insert fails", async () => {
    const before =
      await sql`SELECT next_invoice_number FROM organizations WHERE id = ${a.id}`;
    const invoiceCount =
      await sql`SELECT count(*) FROM invoices WHERE org_id = ${a.id}`;
    const entry = await time.logEntry({
      ...values,
      description: "Reject after counter claim",
      durationMinutes: 60,
      hourlyRateCents: 777,
    });
    await expect(
      time.convertToInvoice({ projectId: a.project, entryIds: [entry.id] }),
    ).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });
    expect(
      await sql`SELECT next_invoice_number FROM organizations WHERE id = ${a.id}`,
    ).toEqual(before);
    expect(
      await sql`SELECT count(*) FROM invoices WHERE org_id = ${a.id}`,
    ).toEqual(invoiceCount);
    expect(
      await sql`SELECT billed_invoice_id FROM time_entries WHERE id = ${entry.id}`,
    ).toEqual([{ billed_invoice_id: null }]);
  });

  it("locks and rechecks time entries in two independent conversion transactions", async () => {
    const entry = await time.logEntry(values);
    const before =
      await sql`SELECT count(*)::int AS count FROM invoices WHERE org_id = ${a.id}`;
    const result = await sql.begin(async (gate) => {
      await gate`SELECT id FROM time_entries WHERE id = ${entry.id} FOR UPDATE`;
      const input = { projectId: a.project, entryIds: [entry.id] };
      const racing = Promise.allSettled([
        time.convertToInvoice(input),
        time.convertToInvoice(input),
      ]);
      await vi.waitFor(async () => {
        const [waiting] = await sql`SELECT count(*)::int AS count
          FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query ILIKE '%time_entries%for update%'`;
        expect(waiting?.count).toBe(2);
      });
      return { racing };
    });
    const outcomes = await result.racing;
    const wins = outcomes.filter((outcome) => outcome.status === "fulfilled");
    const losses = outcomes.filter((outcome) => outcome.status === "rejected");
    expect(wins).toHaveLength(1);
    expect(losses).toMatchObject([{ reason: { code: "CONFLICT" } }]);
    expect(
      await sql`SELECT billed_invoice_id FROM time_entries WHERE id = ${entry.id}`,
    ).toEqual([{ billed_invoice_id: wins[0]?.value.id }]);
    expect(
      await sql`SELECT count(*)::int AS count FROM invoices WHERE org_id = ${a.id}`,
    ).toEqual([{ count: before[0]!.count + 1 }]);
  });

  it("computes filtered totals independently of pagination and reports project burn by currency", async () => {
    await time.updateBudget({ projectId: a.project, budgetMinutes: 120 });
    await time.logEntry({
      ...values,
      durationMinutes: 60,
      hourlyRateCents: 7000,
    });
    await time.logEntry({
      ...values,
      entryDate: "2030-01-11",
      durationMinutes: 30,
      hourlyRateCents: 5000,
      currency: "EUR",
    });
    await time.logEntry({
      ...values,
      entryDate: "2030-02-01",
      durationMinutes: 45,
      billable: false,
    });
    const filtered = {
      projectId: a.project,
      milestoneId: a.milestone,
      billed: false,
      billable: true,
      from: "2030-01-01",
      to: "2030-01-31",
      pageSize: 1,
    };
    const first = await time.listEntries(filtered);
    const next = await time.listEntries({ ...filtered, page: 2 });
    expect(first).toMatchObject({
      entries: [{ currency: "EUR" }],
      totalCount: 2,
      totals: {
        loggedMinutes: 90,
        billableMinutes: 90,
        nonBillableMinutes: 0,
        unbilledByCurrency: [
          { currency: "EUR", amountCents: 2500 },
          { currency: "USD", amountCents: 7000 },
        ],
      },
    });
    expect(next.entries).toMatchObject([{ currency: "USD" }]);
    expect(await time.getProjectBurn({ projectId: a.project })).toMatchObject({
      budgetMinutes: 120,
      loggedMinutes: 135,
      billableMinutes: 90,
      nonBillableMinutes: 45,
      unbilledByCurrency: [
        { currency: "EUR", amountCents: 2500 },
        { currency: "USD", amountCents: 7000 },
      ],
    });
    await time.updateBudget({ projectId: a.project, budgetMinutes: null });
    expect(await time.getProjectBurn({ projectId: a.project })).toMatchObject({
      budgetMinutes: null,
    });
  });
});
