import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seedDemo } from "@/db/seed/demo";
import journal from "../../drizzle/meta/_journal.json";
import { a, b, seedIsolationFixtures } from "./fixtures";
import {
  hasPostgres18,
  installIsolationPolicies,
  isolationPool as sql,
  startIsolationCluster,
  stopIsolationDatabase,
} from "./database";

const migrationsFolder = fileURLToPath(
  new URL("../../drizzle/", import.meta.url),
);

describe.runIf(hasPostgres18)("fresh PostgreSQL journal", () => {
  beforeAll(async () => {
    await startIsolationCluster();
    const db = drizzle(sql);
    // A later conflict must roll back earlier entries, including both 0008 indexes.
    await sql`CREATE TYPE contract_status AS ENUM ('conflict')`;
    await expect(migrate(db, { migrationsFolder })).rejects.toMatchObject({
      cause: { code: "42710" },
    });
    expect(
      await sql`SELECT to_regclass('public.invoices') AS invoices`,
    ).toEqual([{ invoices: null }]);
    expect(await sql`SELECT id FROM drizzle.__drizzle_migrations`).toHaveLength(
      0,
    );
    await sql`DROP TYPE contract_status`;
    await migrate(db, { migrationsFolder });
    await migrate(db, { migrationsFolder });
    await installIsolationPolicies();
    await seedIsolationFixtures();
  }, 30000);
  afterAll(stopIsolationDatabase);

  it("records every journal file exactly once and installs Phase 15", async () => {
    expect(
      await sql`SELECT hash, created_at FROM drizzle.__drizzle_migrations ORDER BY id`,
    ).toEqual(
      journal.entries.map(({ tag, when }) => ({
        hash: createHash("sha256")
          .update(readFileSync(`${migrationsFolder}${tag}.sql`))
          .digest("hex"),
        created_at: String(when),
      })),
    );
    expect(
      await sql`SELECT has_column_privilege('authenticated','organizations','stripe_account_id','SELECT') AS exposed,
      has_column_privilege('authenticated','organizations','name','SELECT') AS readable`,
    ).toEqual([{ exposed: false, readable: true }]);
  });

  it("allows the same invoice number across organizations only", async () => {
    const insert = (
      org: typeof a,
    ) => sql`INSERT INTO invoices (org_id, client_id, number, amount_cents)
      VALUES (${org.id}, ${org.client}, 132, 100)`;
    await insert(a);
    await insert(b);
    await expect(insert(a)).rejects.toMatchObject({
      code: "23505",
      constraint_name: "invoices_org_number_key",
    });
  });

  it("keeps one usable invoice due-date index", async () => {
    expect(
      await sql`SELECT indexname FROM pg_indexes WHERE schemaname = 'public'
      AND tablename = 'invoices' AND indexdef LIKE '%(org_id, status, due_date)%'`,
    ).toEqual([{ indexname: "invoices_overdue_idx" }]);
    await sql.begin(async (tx) => {
      await tx`SET LOCAL enable_seqscan = off`;
      const plan =
        await tx`EXPLAIN SELECT due_date FROM invoices WHERE org_id = ${a.id} AND status = 'sent' ORDER BY due_date LIMIT 1`;
      expect(JSON.stringify(plan)).toContain("invoices_overdue_idx");
    });
  });

  it("provisions all four tiers and protects plans used by existing organizations", async () => {
    expect(
      await sql`SELECT plan, max_projects, max_clients, max_storage_gb, max_members FROM plan_limits ORDER BY plan`,
    ).toEqual(
      ["starter", "pro", "growth", "business"].map((plan) => ({
        plan,
        max_projects: 0,
        max_clients: 0,
        max_storage_gb: 0,
        max_members: 0,
      })),
    );
    await expect(
      sql`DELETE FROM plan_limits WHERE plan = 'starter'`,
    ).rejects.toMatchObject({ code: "23503" });
  });

  it("seeds a stable demo twice without changing configured quotas", async () => {
    await sql`UPDATE plan_limits SET max_projects = 10 WHERE plan = 'pro'`;
    await sql`DELETE FROM plan_limits WHERE plan = 'growth'`;
    for (let run = 0; run < 2; run++) {
      await seedDemo(sql);
      expect(await sql`SELECT plan FROM plan_limits`).toHaveLength(4);
      expect(
        await sql`SELECT max_projects FROM plan_limits WHERE plan = 'pro'`,
      ).toEqual([{ max_projects: 10 }]);
      expect(
        await sql`SELECT p.id FROM organizations o JOIN projects p ON p.org_id = o.id
        JOIN clients c ON c.id = p.client_id AND c.org_id = o.id
        JOIN org_memberships m ON m.org_id = o.id AND m.user_id = o.owner_id
        JOIN invoices i ON i.org_id = o.id AND i.project_id = p.id AND i.client_id = c.id
        JOIN assets asset ON asset.project_id = p.id
        JOIN activity_logs activity ON activity.org_id = o.id
        JOIN invoice_line_items item ON item.invoice_id = i.id
        WHERE o.slug = 'clientspace-demo' AND m.role = 'owner'`,
      ).toHaveLength(1);
    }
  });
});
