import { readFileSync, readdirSync } from "node:fs";
import { is } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import journal from "../../drizzle/meta/_journal.json";
import * as schema from "./schema";

function read(relativePath: string) {
  return readFileSync(
    new URL(`../../${relativePath}`, import.meta.url),
    "utf8",
  );
}

const basePolicies = "supabase/rls-policies.sql";
const supabaseMigrations = readdirSync(
  new URL("../../supabase/migrations/", import.meta.url),
)
  .filter((file) => file.endsWith(".sql"))
  .map((file) => `supabase/migrations/${file}`);
const sqlSources = [
  basePolicies,
  ...supabaseMigrations,
  ...journal.entries.map(({ tag }) => `drizzle/${tag}.sql`),
].map(read);
const installedSql = sqlSources.join("\n");
const executableSql = installedSql
  .replace(/^\s*--.*$/gm, "")
  .replaceAll('"', "");
const tables = Object.values(schema).flatMap((value) =>
  is(value, PgTable) ? [getTableConfig(value)] : [],
);
const serviceOnly = ["auth_events", "bounced_emails", "stripe_webhook_events"];

describe("application RLS manifest", () => {
  it.each(tables)(
    "enables RLS and defines access for $name",
    ({ name, enableRLS }) => {
      expect(enableRLS).toBe(true);
      expect(executableSql).toMatch(
        new RegExp(
          `ALTER TABLE (?:public\\.)?${name} ENABLE ROW LEVEL SECURITY;`,
          "i",
        ),
      );

      const policy = new RegExp(
        `CREATE POLICY [^;]+?\\bON (?:public\\.)?${name}\\b`,
        "i",
      );
      if (serviceOnly.includes(name)) {
        expect(installedSql).toContain(`-- Service-only lock: ${name}`);
        expect(executableSql).not.toMatch(policy);
        expect(executableSql).toMatch(
          new RegExp(
            `REVOKE ALL ON TABLE public\\.${name} FROM PUBLIC, anon, authenticated\\b`,
            "i",
          ),
        );
      } else {
        expect(executableSql).toMatch(policy);
      }
    },
  );

  it("allows authenticated readers to select plan limits", () => {
    expect(executableSql).toMatch(
      /ON public\.plan_limits FOR SELECT TO authenticated/i,
    );
    expect(executableSql).not.toMatch(
      /ON public\.plan_limits FOR (?:ALL|INSERT|UPDATE|DELETE)/i,
    );
  });

  it("provisions the three document buckets privately", () => {
    const setup = read("src/db/seed/setup-invoice-storage.ts");
    const storageWrites =
      executableSql.match(
        /(?:INSERT INTO|UPDATE)\s+storage\.buckets\b[^;]+/gi,
      ) ?? [];
    for (const bucket of ["invoices-pdf", "contracts-pdf", "signatures"]) {
      expect(setup).toMatch(new RegExp(`["']?${bucket}["']?:`));
      for (const statement of storageWrites.filter((sql) =>
        sql.includes(`'${bucket}'`),
      )) {
        expect(statement).not.toMatch(/\btrue\b/i);
      }
    }
    expect(setup).not.toMatch(/\bpublic:\s*true\b/);
    expect(setup).toMatch(/const options = \{\s*public: false,/);
    expect(setup).toContain("storage.createBucket(name, options)");
    expect(setup).toContain("storage.updateBucket(name, options)");
  });
});
