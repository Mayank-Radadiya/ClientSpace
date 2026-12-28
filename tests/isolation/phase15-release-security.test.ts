import { randomUUID } from "node:crypto";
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
import { become, integrations, resetRuntime } from "./runtime";
import { billingRouter } from "@/features/billing/server/router";
import { stripe } from "@/lib/stripe/server";
import {
  InvoiceMutationConflict,
  updateInvoiceInDb,
} from "@/features/invoices/server/mutations";
import {
  hasPostgres18,
  isolationPool as sql,
  startIsolationDatabase,
  stopIsolationDatabase,
} from "./database";
import {
  a,
  b,
  dualClient,
  seedIsolationFixtures,
  secondaryClient,
} from "./fixtures";

const providerColumns = [
  ["plan", "'pro'"],
  ["stripe_account_id", "'acct_foreign'"],
  ["stripe_customer_id", "'cus_foreign'"],
  ["stripe_onboarding_complete", "true"],
  ["stripe_default_currency", "'eur'"],
  ["next_invoice_number", "9999"],
  ["powered_by_hidden", "true"],
  ["owner_id", `'${b.owner}'`],
  ["custom_domain", "'portal.foreign.test'"],
  ["custom_domain_verified", "true"],
  ["custom_domain_status", "'active'"],
  ["custom_domain_error", "'hidden'"],
  ["custom_domain_added_at", "now()"],
  ["custom_domain_verified_at", "now()"],
  ["custom_email_domain", "'foreign.test'"],
  ["custom_email_verified", "true"],
  ["custom_email_domain_id", "'domain_foreign'"],
  ["slack_webhook_url", "'foreign'"],
  ["created_at", "now()"],
  ["id", `'${randomUUID()}'`],
] as const;

function authenticated<T>(
  userId: string,
  orgId: string,
  run: (tx: TransactionSql) => Promise<T>,
) {
  return sql.begin(async (tx) => {
    await tx`SET LOCAL SESSION AUTHORIZATION authenticated`;
    await tx`SELECT set_config('request.jwt.claims', ${JSON.stringify({ role: "authenticated", sub: userId })}, true), set_config('app.current_org_id', ${orgId}, true)`;
    return run(tx);
  });
}

async function apply(file: string) {
  const connection = await sql.reserve();
  try {
    await connection.unsafe(
      readFileSync(
        new URL(`../../supabase/migrations/${file}`, import.meta.url),
        "utf8",
      ),
    );
  } catch (error) {
    await connection`ROLLBACK`;
    throw error;
  } finally {
    connection.release();
  }
}

const external = {
  create: vi.fn(),
  retrieve: vi.fn(),
  login: vi.fn(),
  link: vi.fn(),
};
function caller(userId = a.admin, orgId = a.id) {
  become(userId, orgId);
  return billingRouter.createCaller({
    userId,
    orgId,
    role: "admin",
    availableOrgs: [],
  });
}
const paidMessage =
  "Paid invoices cannot be edited. Create a new invoice or draft adjustment instead.";
const edit = {
  clientId: secondaryClient,
  currency: "EUR" as const,
  taxRateBasisPoints: 2000,
  dueDate: new Date("2030-12-31"),
  items: [{ description: "Changed", quantity: 3, unitPriceCents: 2000 }],
};
async function invoice(status: "sent" | "paid", number: number) {
  const id = randomUUID();
  await sql`INSERT INTO invoices (id, org_id, client_id, number, status, amount_cents, currency, tax_rate_basis_points, due_date, paid_at)
    VALUES (${id}, ${b.id}, ${b.client}, ${number}, ${status}, 1200, 'USD', 0, '2030-01-01', ${status === "paid" ? new Date().toISOString() : null})`;
  await sql`INSERT INTO invoice_line_items (invoice_id, description, quantity, unit_price_cents) VALUES (${id}, 'Original', 1, 1200)`;
  return id;
}
async function snapshot(id: string) {
  return {
    header:
      await sql`SELECT amount_cents, currency, client_id, status, paid_at, tax_rate_basis_points, due_date FROM invoices WHERE id = ${id}`,
    lines:
      await sql`SELECT description, quantity, unit_price_cents FROM invoice_line_items WHERE invoice_id = ${id}`,
  };
}

describe.runIf(hasPostgres18)("Phase 15 release security", () => {
  beforeAll(async () => {
    await startIsolationDatabase({ releaseHardening: false });
    for (const file of [
      "phase12-lock-project-files-uploads.sql",
      "phase13-p4-features-rls.sql",
      "phase14-security-polish-rls.sql",
    ])
      await apply(file);
    // Simulate whole-table and column ACLs left by earlier deployments.
    await sql.unsafe(`GRANT SELECT, INSERT, UPDATE ON public.organizations TO PUBLIC, anon;
      GRANT SELECT (stripe_account_id, stripe_customer_id), INSERT (plan), UPDATE (owner_id)
      ON public.organizations TO PUBLIC, anon;`);
    await apply("phase15-release-security-hardening.sql");
    await apply("phase15-release-security-hardening.sql");
    await seedIsolationFixtures();
    Object.assign(stripe, {
      accounts: {
        create: external.create,
        retrieve: external.retrieve,
        createLoginLink: external.login,
      },
      accountLinks: { create: external.link },
    });
    integrations.useDatabaseMemberships = true;
  }, 30000);
  beforeEach(async () => {
    resetRuntime();
    external.create.mockResolvedValue({
      id: "acct_own",
      metadata: { orgId: a.id },
    });
    external.retrieve.mockImplementation(async (id: string) => ({
      id,
      metadata: { orgId: a.id },
      charges_enabled: true,
      payouts_enabled: true,
    }));
    external.link.mockResolvedValue({
      url: "https://connect.stripe.test/onboard",
    });
    external.login.mockResolvedValue({
      url: "https://connect.stripe.test/login",
    });
    await sql`UPDATE organizations SET stripe_account_id = NULL, stripe_onboarding_complete = false WHERE id = ${a.id}`;
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    await stopIsolationDatabase();
  });

  it.each(providerColumns)(
    "denies authenticated writes to %s",
    async (column, value) => {
      for (const operation of ["INSERT", "UPDATE"] as const) {
        for (const role of ["anon", "authenticated"]) {
          expect(
            await sql`SELECT has_column_privilege(${role}, 'public.organizations', ${column}, ${operation}) AS allowed`,
          ).toEqual([{ allowed: false }]);
        }
        const privileges = await authenticated(
          a.owner,
          a.id,
          (tx) =>
            tx`SELECT has_column_privilege(current_user, 'public.organizations', ${column}, ${operation}) AS allowed`,
        );
        expect(privileges).toEqual([{ allowed: false }]);
        const statement =
          operation === "UPDATE"
            ? `UPDATE organizations SET ${column} = ${value} WHERE id = '${a.id}'`
            : `INSERT INTO organizations (name, slug, ${column === "owner_id" ? "" : "owner_id, "}${column}) VALUES ('Denied', '${randomUUID()}', ${column === "owner_id" ? "" : `'${a.owner}', `}${value})`;
        await expect(
          authenticated(a.owner, a.id, (tx) => tx.unsafe(statement)),
        ).rejects.toMatchObject({ code: "42501" });
      }
    },
  );

  it.each(["stripe_account_id", "stripe_customer_id"])(
    "denies raw reads of %s including a client who owns another org",
    async (column) => {
      for (const userId of [
        a.owner,
        a.admin,
        a.member,
        a.clientUser,
        dualClient,
      ]) {
        await expect(
          authenticated(userId, a.id, (tx) =>
            tx.unsafe(
              `SELECT ${column} FROM organizations WHERE id = '${a.id}'`,
            ),
          ),
        ).rejects.toMatchObject({ code: "42501" });
      }
      for (const role of ["anon", "authenticated"]) {
        const privileges =
          await sql`SELECT has_column_privilege(${role}, 'public.organizations', ${column}, 'SELECT') AS allowed`;
        expect(privileges).toEqual([{ allowed: false }]);
      }
    },
  );

  it.each(["foreign", "missing"])(
    "rejects portal and onboarding links for %s account metadata",
    async (kind) => {
      await sql`UPDATE organizations SET stripe_account_id = 'acct_foreign', stripe_onboarding_complete = true WHERE id = ${a.id}`;
      external.retrieve.mockResolvedValue({
        id: "acct_foreign",
        metadata: kind === "foreign" ? { orgId: b.id } : {},
      });
      const rpc = caller();
      await expect(rpc.createPortalLink()).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      await expect(rpc.createConnectLink()).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      await expect(rpc.getConnectStatus()).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      expect(external.login).not.toHaveBeenCalled();
      expect(external.link).not.toHaveBeenCalled();
    },
  );

  it("persists an admin's Connect binding and reuses it for concurrent requests", async () => {
    const rpc = caller();
    await expect(
      Promise.all([rpc.createConnectLink(), rpc.createConnectLink()]),
    ).resolves.toHaveLength(2);
    expect(
      await sql`SELECT stripe_account_id FROM organizations WHERE id = ${a.id}`,
    ).toEqual([{ stripe_account_id: "acct_own" }]);
    expect(external.create).toHaveBeenCalledTimes(1);
  });

  it("fails closed when the binding update returns zero rows", async () => {
    await sql.unsafe(`CREATE FUNCTION suppress_connect_binding() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NULL; END; $$;
      CREATE TRIGGER suppress_connect_binding BEFORE UPDATE OF stripe_account_id ON organizations
      FOR EACH ROW EXECUTE FUNCTION suppress_connect_binding();`);
    try {
      await expect(caller().createConnectLink()).rejects.toMatchObject({
        code: "CONFLICT",
      });
      expect(
        await sql`SELECT stripe_account_id FROM organizations WHERE id = ${a.id}`,
      ).toEqual([{ stripe_account_id: null }]);
      expect(external.link).not.toHaveBeenCalled();
    } finally {
      await sql.unsafe(
        "DROP TRIGGER suppress_connect_binding ON organizations; DROP FUNCTION suppress_connect_binding();",
      );
    }
  });

  it("rechecks admin membership after waiting for the organization lock", async () => {
    integrations.useDatabaseMemberships = false;
    integrations.memberships.mockResolvedValue([
      {
        orgId: a.id,
        role: "admin",
        organization: { name: a.name, slug: "org-a" },
      },
    ]);
    try {
      const rpc = caller();
      const { pending } = await sql.begin(async (gate) => {
        await gate`SELECT id FROM organizations WHERE id = ${a.id} FOR UPDATE`;
        const pending = rpc.createConnectLink().then(
          (value) => ({ value }),
          (error) => ({ error: error as unknown }),
        );
        await vi.waitFor(async () => {
          const [waiting] =
            await sql`SELECT count(*)::int AS count FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query ILIKE '%organizations%for update%'`;
          expect(waiting?.count).toBe(1);
        });
        await gate`UPDATE org_memberships SET role = 'member' WHERE org_id = ${a.id} AND user_id = ${a.admin}`;
        return { pending };
      });
      expect(await pending).toMatchObject({ error: { code: "FORBIDDEN" } });
      expect(external.create).not.toHaveBeenCalled();
      expect(
        await sql`SELECT stripe_account_id FROM organizations WHERE id = ${a.id}`,
      ).toEqual([{ stripe_account_id: null }]);
    } finally {
      await sql`UPDATE org_memberships SET role = 'admin' WHERE org_id = ${a.id} AND user_id = ${a.admin}`;
      integrations.useDatabaseMemberships = true;
    }
  });

  it("preserves safe owner profile edits and readable payment readiness", async () => {
    await expect(
      authenticated(
        a.owner,
        a.id,
        (tx) =>
          tx`UPDATE organizations SET name = name, custom_email_from_name = 'Agency' WHERE id = ${a.id} RETURNING id, name, stripe_onboarding_complete`,
      ),
    ).resolves.toEqual([
      { id: a.id, name: a.name, stripe_onboarding_complete: false },
    ]);
  });

  it.each([a.member, a.clientUser, b.admin])(
    "rejects a stale admin context for %s",
    async (userId) => {
      // Simulate a stale cached role while preserving real DB membership checks.
      integrations.useDatabaseMemberships = false;
      integrations.memberships.mockResolvedValue([
        {
          orgId: a.id,
          role: "admin",
          organization: { name: a.name, slug: "org-a" },
        },
      ]);
      try {
        await expect(caller(userId).createConnectLink()).rejects.toMatchObject({
          code: "FORBIDDEN",
        });
        expect(
          await sql`SELECT stripe_account_id FROM organizations WHERE id = ${a.id}`,
        ).toEqual([{ stripe_account_id: null }]);
        expect(external.create).not.toHaveBeenCalled();
      } finally {
        integrations.useDatabaseMemberships = true;
      }
    },
  );

  it("rejects manually paid invoice edits without changing financial terms or lines", async () => {
    const id = await invoice("paid", 100);
    const before = await snapshot(id);
    become(b.owner, b.id);
    await expect(updateInvoiceInDb(b.id, id, edit)).rejects.toThrow(
      InvoiceMutationConflict,
    );
    expect(await snapshot(id)).toEqual(before);
  });

  it("rejects an edit after waiting for concurrent settlement to commit paid", async () => {
    const id = await invoice("sent", 101);
    const original = await snapshot(id);
    become(b.owner, b.id);
    const { pending, before } = await sql.begin(async (gate) => {
      await gate`UPDATE invoices SET status = 'paid', paid_at = now() WHERE id = ${id}`;
      const pending = updateInvoiceInDb(b.id, id, edit).then(
        (value) => ({ value }),
        (error) => ({ error: error as unknown }),
      );
      await vi.waitFor(async () => {
        const [waiting] =
          await sql`SELECT count(*)::int AS count FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query ILIKE '%invoices%for update%'`;
        expect(waiting?.count).toBe(1);
      });
      return {
        pending,
        before: await gate`SELECT paid_at FROM invoices WHERE id = ${id}`,
      };
    });
    const result = await pending;
    expect(result).toHaveProperty("error");
    if ("error" in result) {
      expect(result.error).toBeInstanceOf(InvoiceMutationConflict);
      expect(result.error).toHaveProperty("message", paidMessage);
    }
    const after = await snapshot(id);
    expect(after.header).toEqual([
      { ...original.header[0], status: "paid", paid_at: before[0]!.paid_at },
    ]);
    expect(after.lines).toEqual(original.lines);
  });
});
