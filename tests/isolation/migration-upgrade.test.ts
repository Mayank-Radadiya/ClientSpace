import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  hasPostgres18,
  isolationPool as sql,
  startIsolationDatabase,
  stopIsolationDatabase,
} from "./database";
import { a, b } from "./fixtures";

async function stageUpgrade(index: number) {
  if (index === 4) {
    for (const org of [a, b]) {
      await sql`INSERT INTO users (id, email, name) VALUES (${org.owner}, ${org.owner + "@example.invalid"}, ${org.name})`;
      await sql`INSERT INTO organizations (id, name, slug, owner_id) VALUES (${org.id}, ${org.name}, ${org.id}, ${org.owner})`;
      await sql`INSERT INTO clients (id, org_id, email) VALUES (${org.client}, ${org.id}, 'legacy@example.invalid')`;
      await sql`INSERT INTO projects (id, org_id, client_id, name, description, deadline)
        VALUES (${org.project}, ${org.id}, ${org.client}, ${org.name}, '', '2030-01-01')`;
    }
    await sql`INSERT INTO comments (id, org_id, project_id, author_id, body, deleted_at)
      VALUES (${a.comment}, ${a.id}, ${a.project}, ${a.owner}, 'legacy', now())`;
  }
  if (index === 11) {
    await sql`INSERT INTO contracts (id, org_id, project_id, status, signer_id, ip_address, signed_at, document_url)
      VALUES (${a.contract}, ${a.id}, ${a.project}, 'signed', ${a.owner}, '192.0.2.3', '2026-01-01T00:00:00Z', 'legacy.pdf')`;
    const migration = readFileSync(
      new URL("../../drizzle/0011_purple_sasquatch.sql", import.meta.url),
      "utf8",
    );
    for (const project of [null, a.project]) {
      await sql`INSERT INTO contracts (id, org_id, project_id) VALUES (${b.contract}, ${b.id}, ${project})`;
      await expect(sql.unsafe(migration)).rejects.toThrow(
        /legacy contracts.*same.organization/i,
      );
      expect(
        await sql`SELECT signer_id, document_url FROM contracts WHERE id = ${a.contract}`,
      ).toEqual([{ signer_id: a.owner, document_url: "legacy.pdf" }]);
      await sql`DELETE FROM contracts WHERE id = ${b.contract}`;
    }
    await sql`INSERT INTO contracts (id, org_id, project_id) VALUES (${b.contract}, ${b.id}, ${b.project})`;
  }
  if (index === 24) {
    await sql`INSERT INTO invoices (org_id,client_id,number,amount_cents,status,pdf_status)
      VALUES (${a.id},${a.client},57,100,'sent','generating')`;
  }
  if (index === 23) {
    const migration = readFileSync(
      new URL(
        "../../drizzle/0023_plan_catalog_invoice_integrity.sql",
        import.meta.url,
      ),
      "utf8",
    );
    await sql`INSERT INTO invoices (org_id, client_id, number, amount_cents)
      VALUES (${a.id}, ${a.client}, 42, 100), (${a.id}, ${a.client}, 42, 200)`;
    await expect(sql.unsafe(migration)).rejects.toThrow(
      /duplicate invoice numbers/i,
    );
    expect(
      await sql`DELETE FROM invoices WHERE number = 42 RETURNING id`,
    ).toHaveLength(2);
    await sql`INSERT INTO plan_limits VALUES ('starter', 7, 2, 5, 4)`;
  }
}

describe.runIf(hasPostgres18)("populated historical upgrades", () => {
  beforeAll(
    () => startIsolationDatabase({ beforeMigration: stageUpgrade }),
    30000,
  );
  afterAll(stopIsolationDatabase);

  it("upgrades pre-lease 0023 invoices for reconciliation", async () => {
    expect(
      await sql`SELECT pdf_revision,pdf_lease_until,pdf_status FROM invoices WHERE number=57`,
    ).toEqual([
      { pdf_revision: 0, pdf_lease_until: null, pdf_status: "generating" },
    ]);
  });

  it("retains soft deletes and one self-FK after 0003", async () => {
    expect(
      await sql`SELECT deleted_at IS NOT NULL AS deleted FROM comments WHERE id = ${a.comment}`,
    ).toEqual([{ deleted: true }]);
    expect(
      await sql`SELECT conname, confdeltype FROM pg_constraint WHERE conrelid = 'comments'::regclass AND confrelid = 'comments'::regclass`,
    ).toEqual([
      { conname: "comments_parent_id_comments_id_fk", confdeltype: "n" },
    ]);
    expect(
      await sql`SELECT to_regclass('projects_org_created_idx') AS idx`,
    ).toEqual([{ idx: "projects_org_created_idx" }]);
  });

  it("maps local project clients, pending status and document evidence", async () => {
    expect(
      await sql`SELECT client_id, title, status, signer_ip, pdf_url, signed_at FROM contracts WHERE id = ${a.contract}`,
    ).toEqual([
      {
        client_id: a.client,
        title: "Org A",
        status: "signed",
        signer_ip: "192.0.2.3",
        pdf_url: "legacy.pdf",
        signed_at: new Date("2026-01-01T00:00:00Z"),
      },
    ]);
    expect(
      await sql`SELECT client_id, title, status FROM contracts WHERE id = ${b.contract}`,
    ).toEqual([{ client_id: b.client, title: "Org B", status: "draft" }]);
    expect(
      await sql`SELECT signer_id, ip_address, document_url, status FROM migration_archive.contracts_0011 WHERE id = ${a.contract}`,
    ).toEqual([
      {
        signer_id: a.owner,
        ip_address: "192.0.2.3",
        document_url: "legacy.pdf",
        status: "signed",
      },
    ]);
    expect(
      await sql`SELECT has_schema_privilege('authenticated','migration_archive','USAGE') AS exposed`,
    ).toEqual([{ exposed: false }]);
  });

  it("preserves configured limits while filling missing tiers", async () => {
    expect(
      await sql`SELECT max_projects FROM plan_limits WHERE plan = 'starter'`,
    ).toEqual([{ max_projects: 7 }]);
    expect(await sql`SELECT plan FROM plan_limits`).toHaveLength(4);
  });
});
