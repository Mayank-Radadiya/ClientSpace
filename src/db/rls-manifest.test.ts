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

const phase11 = read("supabase/migrations/phase11-v2-rls-completeness.sql");
const teamRoles = "membership.role IN ('owner', 'admin', 'member')";
const adminRoles = "membership.role IN ('owner', 'admin')";

function policyBody(sql: string, name: string) {
  const policy = sql.split(`CREATE POLICY "${name}"\n`)[1]?.split(";")[0];
  expect(policy, name).toBeDefined();
  return policy ?? "";
}

describe("Phase 11 access restrictions", () => {
  it.each([
    ["contacts", "Active team manages contacts"],
    ["project_health", "Active team accesses visible project health"],
    ["project_notes", "Active team manages visible project notes"],
  ])("scopes reads and writes to the active team for %s", (table, name) => {
    const policy = policyBody(phase11, name);
    const [using, check] = policy.split("WITH CHECK");
    for (const clause of [using, check]) {
      expect(clause).toContain(teamRoles);
      expect(clause).toContain(`membership.org_id = ${table}.org_id`);
      expect(clause).toContain("membership.user_id = auth.uid()");
      expect(clause).toContain("current_setting('app.current_org_id', true)");
      if (table.startsWith("project_")) {
        expect(clause).toContain(adminRoles);
        expect(clause).toContain(`assignment.project_id = ${table}.project_id`);
        expect(clause).toContain("assignment.user_id = auth.uid()");
        expect(clause).toContain(`project.org_id = ${table}.org_id`);
        expect(clause).toContain(`project.id = ${table}.project_id`);
      }
    }
    expect(phase11).toContain(
      "GRANT SELECT ON TABLE public.project_health, public.plan_limits TO authenticated",
    );
  });

  it.each([
    ["SELECT", "Active team reads client notes"],
    ["INSERT", "Active team creates own client notes"],
    ["UPDATE", "Authors and admins update client notes"],
    ["DELETE", "Authors and admins delete client notes"],
  ])("restricts client notes %s to the required users", (command, name) => {
    const policy = policyBody(phase11, name);
    expect(policy).toContain(
      `ON public.client_notes FOR ${command} TO authenticated`,
    );
    expect(policy).toContain(teamRoles);
    expect(policy).toContain("membership.org_id = client_notes.org_id");
    expect(policy).toContain("membership.user_id = auth.uid()");
    expect(policy).toContain("current_setting('app.current_org_id', true)");
    if (command === "INSERT") {
      expect(policy).toContain("AND client_notes.author_id = auth.uid()");
    }
    if (command === "UPDATE" || command === "DELETE") {
      expect(policy).toContain(
        `(${adminRoles} OR client_notes.author_id = auth.uid())`,
      );
    }
  });

  it("compares pin state before and after note updates and reserves pinning for admins", () => {
    expect(phase11).toContain("NEW.is_pinned IS DISTINCT FROM OLD.is_pinned");
    expect(phase11).toContain(
      "WHEN TG_OP = 'INSERT' THEN NEW.is_pinned IS TRUE",
    );
    expect(phase11).toContain("BEFORE INSERT OR UPDATE ON public.client_notes");
    expect(
      phase11.split("FUNCTION public.guard_client_note_write()")[1],
    ).toContain(adminRoles);
  });

  it.each([
    basePolicies,
    "supabase/migrations/phase11-v2-rls-completeness.sql",
  ])(
    "limits direct membership insertion to organization owner bootstrap in %s",
    (file) => {
      const sql = read(file);
      const policy = policyBody(sql, "Owners can bootstrap own membership");
      expect(policy).toContain(
        "ON public.org_memberships FOR INSERT TO authenticated",
      );
      expect(policy).toContain("user_id = auth.uid()");
      expect(policy).toContain("AND role = 'owner'");
      expect(policy).toContain("AND public.is_organization_owner(org_id)");
      expect(sql).toContain(
        "organization.id = target_org_id AND organization.owner_id = auth.uid()",
      );
      expect(sql).not.toMatch(
        /CREATE POLICY "(Users can insert own membership|Team can insert memberships)"/,
      );
    },
  );
});

it.each([basePolicies, "supabase/migrations/phase11-v2-rls-completeness.sql"])(
  "requires matching client invitation provenance and an organization admin in %s",
  (file) => {
    const source = read(file);
    const policy = policyBody(
      source,
      "Organization admins can create invitations",
    );
    expect(policy).toContain("FOR INSERT TO authenticated");
    expect(policy).toContain("membership.org_id = invitations.org_id");
    expect(policy).toContain("membership.user_id = auth.uid()");
    expect(policy).toContain(adminRoles);
    expect(policy).toContain("client.id = invitations.client_id");
    expect(policy).toContain("client.org_id = invitations.org_id");
    expect(policy).toContain("lower(client.email) = lower(invitations.email)");
    expect(source).not.toContain('CREATE POLICY "Team can create invitations"');
  },
);

describe("project-files upload policies", () => {
  it("drops direct inserts in the baseline and the idempotent phase12 migration", () => {
    const phase12 = read(
      "supabase/migrations/phase12-lock-project-files-uploads.sql",
    );
    for (const source of [read(basePolicies), phase12]) {
      for (const policy of [
        "Team can upload files",
        "Clients can upload to Client Uploads folder",
      ]) {
        expect(source).toContain(
          `DROP POLICY IF EXISTS "${policy}" ON storage.objects;`,
        );
      }
    }

    const objectPolicies =
      executableSql.match(
        /CREATE POLICY [^;]+?\bON storage\.objects\b[^;]*/gi,
      ) ?? [];
    expect(objectPolicies.some((policy) => /FOR SELECT\b/i.test(policy))).toBe(
      true,
    );
    for (const policy of objectPolicies) {
      // A policy with no FOR clause also permits INSERT by default.
      expect(policy).toMatch(/\bFOR (?:SELECT|UPDATE|DELETE)\b/i);
    }
  });
});
