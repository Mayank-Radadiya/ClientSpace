import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import "./runtime";
import { deleteProject } from "@/features/projects/server/mutations";
import {
  hasPostgres18,
  installStorageLock,
  isolationPool as sql,
  startIsolationDatabase,
  stopIsolationDatabase,
} from "./database";
import {
  a,
  b,
  dualClient,
  dualMember,
  secondaryClient,
  secondaryProject,
  seedIsolationFixtures,
} from "./fixtures";

// Stop the shared bootstrap before 0022. Drizzle's migrator reads the full journal from disk.
vi.mock(import("../../drizzle/meta/_journal.json"), async (importOriginal) => {
  const { default: journal } = await importOriginal();
  return {
    default: {
      ...journal,
      entries: journal.entries.filter(({ idx }) => idx < 22),
    },
  };
});

type Session = { userId: string; orgId?: string } | "anon" | "service_role";

function asSession<T>(
  session: Session,
  run: (tx: TransactionSql) => Promise<T>,
) {
  const role = typeof session === "string" ? session : "authenticated";
  const claims =
    typeof session === "string" ? { role } : { role, sub: session.userId };
  const orgId = typeof session === "string" ? "" : (session.orgId ?? "");

  return sql.begin(async (tx) => {
    await tx`SELECT set_config('role', ${role}, true),
      set_config('request.jwt.claims', ${JSON.stringify(claims)}, true),
      set_config('app.current_org_id', ${orgId}, true)`;
    return run(tx);
  });
}

const migration = new URL(
  "../../supabase/migrations/phase13-p4-features-rls.sql",
  import.meta.url,
);
const legacyShare = randomUUID();
const orphanShare = randomUUID();
const legacyCsat = randomUUID();
const crossOrgCsat = randomUUID();
const otherClientCsat = randomUUID();
const legacyPreference = randomUUID();
const migrationsFolder = fileURLToPath(
  new URL("../../drizzle/", import.meta.url),
);

const records = [a, b].map((org) => ({
  org,
  draft: randomUUID(),
  sent: randomUUID(),
  thread: randomUUID(),
  subscription: randomUUID(),
}));

// Test projections use only columns available to authenticated callers.
const visibility = [
  { table: "message_threads", member: true, client: true },
  { table: "messages", member: true, client: true },
  { table: "message_read_states", member: false, client: true, owner: false },
  { table: "time_entries", member: true, client: false },
  { table: "recurring_invoice_schedules", member: false, client: false },
  { table: "invoice_reminder_logs", member: false, client: false },
  { table: "share_links", member: true, client: false },
  { table: "csat_responses", member: true, client: false },
  { table: "contract_templates", member: true, client: false },
  { table: "contract_clauses", member: true, client: false },
  { table: "project_templates", member: true, client: false },
  { table: "onboarding_checklist_items", member: true, client: true },
  { table: "status_digests", member: true, client: true },
  { table: "webhook_subscriptions", member: false, client: false },
  { table: "webhook_deliveries", member: false, client: false },
] as const;

async function seedPhase4Fixtures() {
  await asSession("service_role", async (tx) => {
    for (const { org, thread, subscription, draft, sent } of records) {
      await tx`INSERT INTO message_threads (id, org_id, client_id, project_id, subject, created_by)
        VALUES (${thread}, ${org.id}, ${org.client}, ${org.project}, 'Updates', ${org.owner})`;
      await tx`INSERT INTO messages (org_id, thread_id, sender_id, sender_role, body)
        VALUES (${org.id}, ${thread}, ${org.owner}, 'team', 'Project update')`;
      await tx`INSERT INTO message_read_states (org_id, thread_id, user_id)
        VALUES (${org.id}, ${thread}, ${org.clientUser})`;
      await tx`INSERT INTO time_entries (org_id, project_id, milestone_id, user_id, description, duration_minutes,
          hourly_rate_cents, currency, entry_date)
        VALUES (${org.id}, ${org.project}, ${org.milestone}, ${org.member}, 'Implementation', 90, 12000, 'USD', '2030-01-01')`;
      await tx`INSERT INTO recurring_invoice_schedules (org_id, client_id, project_id, title, currency, cadence,
          next_run_at, line_items_json, created_by)
        VALUES (${org.id}, ${org.client}, ${org.project}, 'Retainer', 'USD', 'monthly', '2030-01-01',
          '[{"description":"Retainer","quantity":1,"unitPriceCents":12000}]', ${org.owner})`;
      await tx`INSERT INTO invoice_reminder_logs (org_id, invoice_id, reminder_type, recipient_email)
        VALUES (${org.id}, ${org.invoice}, 'overdue', 'test@example.invalid')`;
      await tx`INSERT INTO share_links (org_id, entity_id, entity_type, token, token_hash, password_hash, created_by)
        VALUES (${org.id}, ${org.project}, 'project', ${randomUUID()}, ${`digest-${org.id}`}, 'password-digest-fixture', ${org.owner})`;
      await tx`INSERT INTO csat_responses (org_id, project_id, client_id, score, token_hash, expires_at, submitted_at)
        VALUES (${org.id}, ${org.project}, ${org.client}, 4, ${`digest-${org.id}`}, '2030-01-02', '2030-01-01')`;
      await tx`INSERT INTO contract_templates (org_id, name, body_html, created_by)
        VALUES (${org.id}, 'Template', '<p>Template</p>', ${org.owner})`;
      await tx`INSERT INTO contract_clauses (org_id, title, category, body_html, created_by)
        VALUES (${org.id}, 'Clause', 'Payment', '<p>Clause</p>', ${org.owner})`;
      await tx`INSERT INTO project_templates (org_id, name, created_by)
        VALUES (${org.id}, 'Standard project', ${org.owner})`;
      await tx`INSERT INTO onboarding_checklist_items (org_id, project_id, client_id, item_key, title)
        VALUES (${org.id}, ${org.project}, ${org.client}, 'intake', 'Complete intake')`;
      await tx`INSERT INTO status_digests (id, org_id, project_id, client_id, period_start, period_end, summary_markdown,
          status, sent_at, created_by)
        VALUES (${draft}, ${org.id}, ${org.project}, ${org.client}, '2030-01-08', '2030-01-14', 'Draft', 'draft', NULL, ${org.owner}),
          (${sent}, ${org.id}, ${org.project}, ${org.client}, '2030-01-01', '2030-01-07', 'Sent', 'sent', '2030-01-08', ${org.owner})`;
      await tx`INSERT INTO webhook_subscriptions (id, org_id, url, events_json, signing_secret_ciphertext, secret_prefix, created_by)
        VALUES (${subscription}, ${org.id}, 'https://example.invalid/hooks', '["invoice.paid"]',
          'encrypted-fixture', 'prefix', ${org.owner})`;
      await tx`INSERT INTO webhook_deliveries (org_id, subscription_id, event_id, event_type)
        VALUES (${org.id}, ${subscription}, 'event-1', 'invoice.paid')`;
    }
  });
}

describe("Phase 4 schema upgrade", () => {
  it("installs the workspace preference key before retiring user-only uniqueness", () => {
    const migration = readFileSync(
      new URL("../../drizzle/0022_phase4_features.sql", import.meta.url),
      "utf8",
    );
    const addKey = migration.indexOf(
      'ADD CONSTRAINT "notification_preferences_user_org_key" UNIQUE("user_id","org_id")',
    );
    const removeKey = migration.indexOf(
      'DROP CONSTRAINT "notification_preferences_user_id_unique"',
    );
    expect(addKey).toBeGreaterThanOrEqual(0);
    expect(removeKey).toBeGreaterThan(addKey);
  });

  it.each([
    "drizzle/0022_phase4_features.sql",
    "supabase/migrations/phase13-p4-features-rls.sql",
  ])("preserves tables, columns and records in %s", (path) => {
    const statements = readFileSync(
      new URL(`../../${path}`, import.meta.url),
      "utf8",
    ).replace(/^\s*--.*$/gm, "");
    expect(statements).not.toMatch(
      /\b(?:DROP\s+(?:TABLE|COLUMN)|DELETE\s+FROM|TRUNCATE)\b/i,
    );
  });
});

describe.runIf(hasPostgres18)("Phase 4 RLS on disposable PostgreSQL 18", () => {
  beforeAll(async () => {
    await startIsolationDatabase({ releaseHardening: false });
    await seedIsolationFixtures();
    await installStorageLock();

    for (const org of [a, b]) {
      await sql`INSERT INTO activity_logs (org_id, project_id, actor_id, event_type, metadata)
        VALUES (${org.id}, ${org.project}, ${org.owner}, 'contract.signed', '{"signerName":"Private signer","contractTitle":"Private agreement"}'),
          (${org.id}, ${org.project}, ${org.owner}, 'invoice.draft', '{"invoiceNumber":1234}'),
          (${org.id}, NULL, ${org.owner}, 'billing.changed', '{"billing":"Private billing event"}')`;
    }
    await sql`INSERT INTO share_links (id, entity_type, entity_id, token, created_by)
      VALUES (${legacyShare}, 'project', ${a.project}, 'legacy-share-fixture', ${a.owner}),
        (${orphanShare}, 'asset', ${randomUUID()}, 'orphan-share-fixture', ${a.owner})`;
    await sql`INSERT INTO csat_responses (id, project_id, client_id, score, feedback)
      VALUES (${legacyCsat}, ${a.project}, ${a.client}, 5, 'Legacy response'),
        (${crossOrgCsat}, ${a.project}, ${b.client}, 2, 'Cross-org legacy response'),
        (${otherClientCsat}, ${b.project}, ${secondaryClient}, 3, 'Other client legacy response')`;
    await sql`INSERT INTO notification_preferences (id, user_id, org_id, preferences)
      VALUES (${legacyPreference}, ${dualMember}, ${a.id}, '{"email":true}')`;

    // Match the permissive default ACLs used by Supabase before Phase 13.
    await sql.unsafe(`
      GRANT ALL ON TABLE public.share_links, public.csat_responses TO anon, authenticated, service_role;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
      CREATE SCHEMA drizzle;
      CREATE TABLE drizzle.__drizzle_migrations (
        id serial PRIMARY KEY, hash text NOT NULL, created_at bigint
      );
    `);
    expect(
      await sql`SELECT to_regclass('public.webhook_subscriptions') AS phase4`,
    ).toEqual([{ phase4: null }]);
    const { entries } = JSON.parse(
      readFileSync(
        new URL("../../drizzle/meta/_journal.json", import.meta.url),
        "utf8",
      ),
    ) as {
      entries: { tag: string; when: number }[];
    };
    const previous = entries.find(({ tag }) => tag.startsWith("0021_"))!;
    const upgrade = entries.find(({ tag }) => tag.startsWith("0022_"))!;
    // The shared bootstrap ran the preceding SQL without migration history.
    await sql`INSERT INTO drizzle.__drizzle_migrations (hash, created_at)
      VALUES ('fixture-baseline', ${previous.when})`;
    const database = drizzle(sql);
    await migrate(database, { migrationsFolder });
    await migrate(database, { migrationsFolder });
    expect(
      await sql`SELECT count(*)::int AS count FROM drizzle.__drizzle_migrations WHERE created_at = ${upgrade.when}`,
    ).toEqual([{ count: 1 }]);
    await asSession("anon", (tx) => tx`SELECT token FROM share_links`);
    expect(
      await asSession(
        "anon",
        (tx) => tx`SELECT
        has_column_privilege(current_user, 'public.csat_responses', 'score', 'SELECT') AS can_read`,
      ),
    ).toEqual([{ can_read: true }]);
    await asSession(
      "anon",
      (tx) => tx`SELECT signing_secret_ciphertext FROM webhook_subscriptions`,
    );
    await asSession(
      { userId: a.owner },
      (tx) => tx`SELECT password_hash FROM share_links`,
    );

    const connection = await sql.reserve();
    try {
      const phase13 = readFileSync(migration, "utf8");
      await connection.unsafe(phase13);
      await connection.unsafe(phase13);
      for (const file of [
        "phase14-security-polish-rls.sql",
        "phase15-release-security-hardening.sql",
      ]) {
        await connection.unsafe(
          readFileSync(
            new URL(`../../supabase/migrations/${file}`, import.meta.url),
            "utf8",
          ),
        );
      }
    } catch (error) {
      await connection`ROLLBACK`;
      throw error;
    } finally {
      connection.release();
    }
    await seedPhase4Fixtures();
  }, 30_000);
  afterAll(stopIsolationDatabase);

  it("deletes an authorized project with its response while preserving unrelated CSAT data", async () => {
    const projectId = randomUUID();
    await sql`INSERT INTO projects (id, org_id, client_id, name, description, deadline)
      VALUES (${projectId}, ${a.id}, ${a.client}, 'Disposable project', '', '2030-01-01')`;
    const [response] = await asSession(
      "service_role",
      (tx) => tx`INSERT INTO csat_responses
      (org_id, project_id, client_id, score) VALUES (${a.id}, ${projectId}, ${a.client}, 4) RETURNING id`,
    );
    await expect(
      deleteProject({ orgId: a.id, userId: a.member }, projectId),
    ).rejects.toThrow("Project not found or delete failed.");
    await expect(
      deleteProject({ orgId: a.id, userId: a.admin }, projectId),
    ).resolves.toEqual({ id: projectId });
    expect(await sql`SELECT id FROM projects WHERE id = ${projectId}`).toEqual(
      [],
    );
    expect(
      await sql`SELECT id FROM csat_responses WHERE id = ${response!.id}`,
    ).toEqual([]);
    expect(
      await sql`SELECT score, feedback FROM csat_responses WHERE id = ${legacyCsat}`,
    ).toEqual([{ score: 5, feedback: "Legacy response" }]);
  });

  it("lets the service lock a survey response but prevents changes to submitted data and its id", async () => {
    const owner = { userId: a.owner, orgId: a.id };
    const lock = (session: Session) =>
      asSession(
        session,
        (tx) =>
          tx`SELECT id FROM csat_responses WHERE id = ${legacyCsat} FOR UPDATE`,
      );
    await expect(lock("service_role")).resolves.toEqual([{ id: legacyCsat }]);
    await expect(lock(owner)).rejects.toMatchObject({ code: "42501" });
    await expect(
      asSession(
        owner,
        (tx) =>
          tx`UPDATE csat_responses SET id = ${randomUUID()} WHERE id = ${legacyCsat}`,
      ),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      asSession(
        "service_role",
        (tx) =>
          tx`UPDATE csat_responses SET id = ${randomUUID()} WHERE id = ${legacyCsat}`,
      ),
    ).rejects.toMatchObject({
      code: "42501",
      message: "Survey responses cannot be updated",
    });
    await expect(
      asSession(
        "service_role",
        (tx) =>
          tx`UPDATE csat_responses SET score = 1 WHERE id = ${legacyCsat}`,
      ),
    ).rejects.toMatchObject({ code: "42501" });
    expect(
      await sql`SELECT id, score FROM csat_responses WHERE id = ${legacyCsat}`,
    ).toEqual([{ id: legacyCsat, score: 5 }]);
  });

  it("blocks direct reads of private activity for clients in both organizations", async () => {
    for (const org of [a, b]) {
      const logs = (userId: string) =>
        asSession(
          { userId },
          (tx) => tx`
          SELECT org_id, event_type FROM activity_logs WHERE event_type <> 'project_created'
          ORDER BY event_type
        `,
        );
      await expect(logs(org.clientUser)).resolves.toEqual([]);
      for (const user of [org.owner, org.admin, org.member]) {
        await expect(logs(user)).resolves.toEqual([
          { org_id: org.id, event_type: "billing.changed" },
          { org_id: org.id, event_type: "contract.signed" },
          { org_id: org.id, event_type: "invoice.draft" },
        ]);
      }
    }
    await expect(
      asSession(
        { userId: dualClient },
        (tx) => tx`SELECT DISTINCT org_id FROM activity_logs`,
      ),
    ).resolves.toEqual([{ org_id: a.id }]);
  });

  it("shows team members activity for assigned, same-organization projects", async () => {
    const assigned = randomUUID();
    const unassigned = randomUUID();
    const mismatched = randomUUID();
    await sql`INSERT INTO activity_logs (id, org_id, project_id, actor_id, event_type, metadata)
      VALUES (${assigned}, ${b.id}, ${b.project}, ${b.owner}, 'assignment-control', '{}'),
        (${unassigned}, ${b.id}, ${secondaryProject}, ${b.owner}, 'unassigned-project', '{}'),
        (${mismatched}, ${b.id}, ${a.project}, ${b.owner}, 'mismatched-project', '{}')`;
    const visible = (userId: string) =>
      asSession(
        { userId },
        (tx) =>
          tx`SELECT id FROM activity_logs WHERE id IN (${assigned}, ${unassigned}, ${mismatched})`,
      );
    await expect(visible(b.member)).resolves.toEqual([{ id: assigned }]);
    await expect(visible(dualMember)).resolves.toEqual([{ id: assigned }]);
    expect(new Set(await visible(b.owner))).toEqual(
      new Set([{ id: assigned }, { id: unassigned }]),
    );
  });

  it("preserves preferences and permits a second workspace for the same user", async () => {
    await asSession(
      { userId: dualMember, orgId: b.id },
      (tx) => tx`
      INSERT INTO notification_preferences (user_id, org_id, preferences)
      VALUES (${dualMember}, ${b.id}, '{"email":false}')
    `,
    );
    await expect(
      asSession(
        { userId: dualMember, orgId: a.id },
        (tx) => tx`
        SELECT id, preferences FROM notification_preferences
      `,
      ),
    ).resolves.toEqual([
      { id: legacyPreference, preferences: { email: true } },
    ]);
    await expect(
      asSession(
        { userId: dualMember, orgId: b.id },
        (tx) => tx`
        INSERT INTO notification_preferences (user_id, org_id) VALUES (${dualMember}, ${b.id})
      `,
      ),
    ).rejects.toMatchObject({ code: "23505" });
  });

  it.each(visibility)(
    "enforces tenant and role visibility on $table",
    async (rule) => {
      async function read(session: Session) {
        const rows = await asSession(
          session,
          (tx) => tx<{ org_id: string | null }[]>`
        SELECT org_id FROM ${tx(rule.table)}
      `,
        );
        return [...new Set(rows.map((row) => row.org_id))].sort();
      }

      for (const org of [a, b]) {
        await expect(
          read({ userId: org.owner, orgId: org.id }),
        ).resolves.toEqual("owner" in rule && !rule.owner ? [] : [org.id]);
        await expect(
          read({ userId: org.admin, orgId: org.id }),
        ).resolves.toEqual("owner" in rule && !rule.owner ? [] : [org.id]);
        await expect(
          read({ userId: org.member, orgId: org.id }),
        ).resolves.toEqual(rule.member ? [org.id] : []);
        await expect(
          read({ userId: org.clientUser, orgId: org.id }),
        ).resolves.toEqual(rule.client ? [org.id] : []);
        await expect(
          read({ userId: org.owner, orgId: org === a ? b.id : a.id }),
        ).resolves.toEqual([]);
        await expect(read({ userId: org.owner })).resolves.toEqual([]);
      }
      await expect(read("anon")).rejects.toMatchObject({ code: "42501" });
      await expect(read("service_role")).resolves.toEqual(
        rule.table === "share_links" || rule.table === "csat_responses"
          ? [a.id, b.id, null]
          : [a.id, b.id],
      );
    },
  );

  it.each(visibility)(
    "installs RLS and an immutable tenant guard on $table",
    async ({ table }) => {
      await expect(sql`SELECT relrowsecurity, attnotnull
      FROM pg_catalog.pg_class AS relation
      JOIN pg_catalog.pg_attribute AS attribute ON attribute.attrelid = relation.oid
      WHERE relation.oid = to_regclass(${`public.${table}`}) AND attribute.attname = 'org_id'`).resolves.toEqual(
        [
          {
            relrowsecurity: true,
            attnotnull: table !== "share_links" && table !== "csat_responses",
          },
        ],
      );
      await expect(
        sql`UPDATE ${sql(table)} SET org_id = ${b.id} WHERE org_id = ${a.id}`,
      ).rejects.toMatchObject({ code: "42501" });
    },
  );

  it("authenticates sender identities and keeps clients on their own threads", async () => {
    const thread = records[1]!.thread;
    const client = { userId: b.clientUser, orgId: b.id };
    const other = { userId: dualClient, orgId: b.id };
    const team = { userId: b.member, orgId: b.id };
    const send = (session: Session, sender: string, senderRole: string) =>
      asSession(
        session,
        (
          tx,
        ) => tx`INSERT INTO messages (org_id, thread_id, sender_id, sender_role, body)
        VALUES (${b.id}, ${thread}, ${sender}, ${senderRole}, 'Reply') RETURNING body`,
      );
    const create = (createdBy: string, clientId: string, projectId: string) =>
      asSession(
        client,
        (
          tx,
        ) => tx`INSERT INTO message_threads (org_id, client_id, project_id, subject, created_by)
        VALUES (${b.id}, ${clientId}, ${projectId}, 'New thread', ${createdBy}) RETURNING subject`,
      );

    await expect(send(client, b.clientUser, "client")).resolves.toEqual([
      { body: "Reply" },
    ]);
    await expect(send(team, b.member, "team")).resolves.toEqual([
      { body: "Reply" },
    ]);
    for (const attempt of [
      () => send(client, b.clientUser, "team"),
      () => send(client, b.owner, "client"),
      () => send(team, b.member, "client"),
      () => send(other, dualClient, "client"),
      () => create(b.owner, b.client, b.project),
      () => create(b.clientUser, secondaryClient, secondaryProject),
    ]) {
      await expect(attempt()).rejects.toMatchObject({ code: "42501" });
    }
    await expect(create(b.clientUser, b.client, b.project)).resolves.toEqual([
      { subject: "New thread" },
    ]);
    await expect(
      asSession(
        other,
        (tx) => tx`SELECT id FROM message_threads WHERE id = ${thread}`,
      ),
    ).resolves.toEqual([]);
    await expect(
      asSession(
        other,
        (tx) =>
          tx`UPDATE message_read_states SET last_read_at = now() WHERE thread_id = ${thread} RETURNING id`,
      ),
    ).resolves.toEqual([]);
  });

  it("keeps stored sender roles and the thread audience intact for service writes", async () => {
    const thread = records[1]!.thread;
    await expect(
      asSession(
        "service_role",
        (
          tx,
        ) => tx`INSERT INTO messages (org_id, thread_id, sender_id, sender_role, body)
      VALUES (${b.id}, ${thread}, ${b.clientUser}, 'team', 'Spoofed team reply')`,
      ),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      asSession(
        "service_role",
        (
          tx,
        ) => tx`INSERT INTO messages (org_id, thread_id, sender_id, sender_role, body)
      VALUES (${b.id}, ${thread}, ${dualClient}, 'client', 'Spoofed client reply')`,
      ),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      asSession(
        "service_role",
        (tx) => tx`UPDATE message_threads
      SET client_id = ${secondaryClient}, project_id = ${secondaryProject} WHERE id = ${thread}`,
      ),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("lets a participant insert their read state on a visible thread under their own identity", async () => {
    const thread = records[1]!.thread;
    const team = { userId: b.member, orgId: b.id };
    const markRead = (userId: string) =>
      asSession(
        team,
        (tx) => tx`INSERT INTO message_read_states
      (org_id, thread_id, user_id) VALUES (${b.id}, ${thread}, ${userId}) RETURNING user_id`,
      );
    await expect(
      asSession(
        team,
        (tx) => tx`SELECT id FROM message_threads WHERE id = ${thread}`,
      ),
    ).resolves.toEqual([{ id: thread }]);
    await expect(markRead(b.owner)).rejects.toMatchObject({ code: "42501" });
    await expect(markRead(b.member)).resolves.toEqual([{ user_id: b.member }]);
  });

  it("permits only the assigned client to complete a pending checklist item", async () => {
    const client = { userId: b.clientUser, orgId: b.id };
    const other = { userId: dualClient, orgId: b.id };
    await expect(
      asSession(
        other,
        (tx) => tx`UPDATE onboarding_checklist_items SET status = 'completed',
        completed_at = now(), completed_by = ${dualClient} WHERE client_id = ${b.client} RETURNING status`,
      ),
    ).resolves.toEqual([]);
    await expect(
      asSession(
        client,
        (tx) => tx`UPDATE onboarding_checklist_items SET status = 'skipped'`,
      ),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      asSession(
        client,
        (tx) => tx`UPDATE onboarding_checklist_items
        SET status = 'completed', completed_at = now(), completed_by = ${b.clientUser}, required = false`,
      ),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      asSession(
        client,
        (tx) => tx`UPDATE onboarding_checklist_items
        SET status = 'completed', completed_at = now(), completed_by = ${b.owner}`,
      ),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      asSession(
        client,
        (tx) => tx`UPDATE onboarding_checklist_items SET status = 'completed',
        completed_at = now(), completed_by = ${b.clientUser} RETURNING status`,
      ),
    ).resolves.toEqual([{ status: "completed" }]);
    await expect(
      asSession(
        client,
        (tx) => tx`UPDATE onboarding_checklist_items
        SET status = 'pending', completed_at = NULL, completed_by = NULL`,
      ),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("allows safe projections while denying secret-column and wildcard reads", async () => {
    const owner = { userId: a.owner, orgId: a.id };
    await expect(
      asSession(
        owner,
        (tx) =>
          tx`SELECT id, entity_type FROM share_links WHERE org_id = ${a.id}`,
      ),
    ).resolves.toEqual(
      expect.arrayContaining([{ id: legacyShare, entity_type: "project" }]),
    );
    await expect(
      asSession(
        owner,
        (tx) => tx`SELECT url, secret_prefix FROM webhook_subscriptions`,
      ),
    ).resolves.toEqual([
      { url: "https://example.invalid/hooks", secret_prefix: "prefix" },
    ]);

    for (const { table, column } of [
      { table: "share_links", column: "token" },
      { table: "share_links", column: "token_hash" },
      { table: "share_links", column: "password_hash" },
      { table: "webhook_subscriptions", column: "signing_secret_ciphertext" },
    ] as const) {
      await expect(
        asSession(owner, (tx) => tx`SELECT ${tx(column)} FROM ${tx(table)}`),
      ).rejects.toMatchObject({ code: "42501" });
      await expect(
        asSession(owner, (tx) => tx`SELECT * FROM ${tx(table)}`),
      ).rejects.toMatchObject({ code: "42501" });
      await expect(
        asSession("anon", (tx) => tx`SELECT ${tx(column)} FROM ${tx(table)}`),
      ).rejects.toMatchObject({ code: "42501" });
    }
    await expect(
      asSession(
        "service_role",
        (tx) => tx`SELECT signing_secret_ciphertext
      FROM webhook_subscriptions WHERE org_id = ${a.id}`,
      ),
    ).resolves.toEqual([{ signing_secret_ciphertext: "encrypted-fixture" }]);
    await expect(
      asSession(
        "service_role",
        (tx) => tx`SELECT token, token_hash, password_hash
      FROM share_links WHERE id = ${legacyShare}`,
      ),
    ).resolves.toEqual([
      { token: "legacy-share-fixture", token_hash: null, password_hash: null },
    ]);
  });

  it("lets managers insert and update share and webhook metadata with safe RETURNING columns", async () => {
    const member = { userId: a.member, orgId: a.id };
    const admin = { userId: a.admin, orgId: a.id };
    await expect(
      asSession(
        member,
        (tx) => tx`INSERT INTO share_links
      (org_id, entity_id, entity_type, token, token_hash, created_by)
      VALUES (${a.id}, ${a.asset}, 'asset', ${randomUUID()}, 'new-hash-fixture', ${a.member})
      RETURNING entity_type, revoked_at`,
      ),
    ).resolves.toEqual([{ entity_type: "asset", revoked_at: null }]);
    await expect(
      asSession(
        member,
        (tx) => tx`UPDATE share_links SET max_views = 3
      WHERE entity_id = ${a.asset} RETURNING max_views`,
      ),
    ).resolves.toEqual([{ max_views: 3 }]);
    await expect(
      asSession(
        admin,
        (tx) => tx`INSERT INTO webhook_subscriptions
      (org_id, url, events_json, signing_secret_ciphertext, secret_prefix, created_by)
      VALUES (${a.id}, 'https://example.invalid/new', '["invoice.paid"]', 'new-encrypted-fixture', 'prefix2', ${a.admin})
      RETURNING url, secret_prefix`,
      ),
    ).resolves.toEqual([
      { url: "https://example.invalid/new", secret_prefix: "prefix2" },
    ]);
    await expect(
      asSession(
        admin,
        (tx) => tx`UPDATE webhook_subscriptions SET active = false
      WHERE secret_prefix = 'prefix2' RETURNING active`,
      ),
    ).resolves.toEqual([{ active: false }]);
    await expect(
      asSession(
        member,
        (tx) => tx`INSERT INTO webhook_subscriptions
      (org_id, url, events_json, signing_secret_ciphertext, secret_prefix, created_by)
      VALUES (${a.id}, 'https://example.invalid/denied', '["invoice.paid"]', 'encrypted-fixture', 'deny', ${a.owner})`,
      ),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("validates same-org and same-client references even for service writes", async () => {
    const attempt = (run: (tx: TransactionSql) => Promise<unknown>) =>
      expect(asSession("service_role", run)).rejects.toMatchObject({
        code: "23503",
      });

    await attempt(
      (
        tx,
      ) => tx`INSERT INTO message_threads (org_id, client_id, project_id, subject, created_by)
      VALUES (${b.id}, ${b.client}, ${secondaryProject}, 'Wrong client', ${b.owner})`,
    );
    await attempt(
      (
        tx,
      ) => tx`INSERT INTO messages (org_id, thread_id, sender_id, sender_role, body)
      VALUES (${a.id}, ${records[1]!.thread}, ${a.owner}, 'team', 'Wrong tenant')`,
    );
    await attempt(
      (
        tx,
      ) => tx`INSERT INTO time_entries (org_id, project_id, milestone_id, user_id,
      description, duration_minutes, hourly_rate_cents, currency, entry_date)
      VALUES (${a.id}, ${a.project}, ${b.milestone}, ${a.member}, 'Wrong milestone', 30, 0, 'USD', '2030-01-01')`,
    );
    await attempt(
      (tx) =>
        tx`UPDATE time_entries SET billed_invoice_id = ${b.invoice} WHERE org_id = ${a.id}`,
    );
    await attempt(
      (
        tx,
      ) => tx`INSERT INTO invoice_reminder_logs (org_id, invoice_id, reminder_type, recipient_email)
      VALUES (${a.id}, ${b.invoice}, 'due', 'test@example.invalid')`,
    );
    await attempt(
      (
        tx,
      ) => tx`INSERT INTO webhook_deliveries (org_id, subscription_id, event_id, event_type)
      VALUES (${a.id}, ${records[1]!.subscription}, 'event-2', 'invoice.paid')`,
    );
    await attempt(
      (
        tx,
      ) => tx`INSERT INTO share_links (org_id, entity_id, entity_type, token, created_by)
      VALUES (${a.id}, ${b.asset}, 'asset', ${randomUUID()}, ${a.owner})`,
    );
    await attempt(
      (
        tx,
      ) => tx`INSERT INTO csat_responses (org_id, project_id, client_id, score)
      VALUES (${b.id}, ${secondaryProject}, ${b.client}, 3)`,
    );

    await expect(
      asSession(
        "service_role",
        (tx) => tx`UPDATE contract_templates SET org_id = ${b.id}
      WHERE org_id = ${a.id}`,
      ),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      asSession(
        "service_role",
        (
          tx,
        ) => tx`INSERT INTO contract_templates (org_id, name, body_html, created_by)
      VALUES (${a.id}, 'Wrong tenant author', '', ${b.owner})`,
      ),
    ).rejects.toMatchObject({ code: "23503" });
  });

  it("limits client digest reads to its own sent periods", async () => {
    await expect(
      asSession(
        { userId: b.clientUser, orgId: b.id },
        (tx) => tx`SELECT id FROM status_digests`,
      ),
    ).resolves.toEqual([{ id: records[1]!.sent }]);
    await expect(
      asSession(
        { userId: dualClient, orgId: b.id },
        (tx) => tx`SELECT id FROM status_digests`,
      ),
    ).resolves.toEqual([]);
    await expect(
      asSession(
        { userId: b.owner, orgId: b.id },
        (tx) => tx`UPDATE status_digests
        SET status = 'sent', sent_at = now() WHERE id = ${records[1]!.draft} RETURNING id`,
      ),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("rejects invalid time and schedule fields and duplicate service deliveries", async () => {
    const bRecords = records[1]!;
    const service = (run: (tx: TransactionSql) => Promise<unknown>) =>
      asSession("service_role", run);
    await expect(
      service(
        (tx) =>
          tx`UPDATE time_entries SET duration_minutes = 0 WHERE org_id = ${a.id}`,
      ),
    ).rejects.toMatchObject({ code: "23514" });
    await expect(
      service(
        (tx) =>
          tx`UPDATE recurring_invoice_schedules SET cadence = 'daily' WHERE org_id = ${a.id}`,
      ),
    ).rejects.toMatchObject({ code: "23514" });
    await expect(
      service(
        (
          tx,
        ) => tx`INSERT INTO invoice_reminder_logs (org_id, invoice_id, reminder_type, recipient_email)
      VALUES (${b.id}, ${b.invoice}, 'overdue', 'test@example.invalid')`,
      ),
    ).rejects.toMatchObject({ code: "23505" });
    await expect(
      service(
        (
          tx,
        ) => tx`INSERT INTO webhook_deliveries (org_id, subscription_id, event_id, event_type)
      VALUES (${b.id}, ${bRecords.subscription}, 'event-1', 'invoice.paid')`,
      ),
    ).rejects.toMatchObject({ code: "23505" });
    await expect(
      service(
        (tx) => tx`INSERT INTO csat_responses
      (org_id, project_id, client_id, score, token_hash, expires_at, submitted_at)
      VALUES (${b.id}, ${b.project}, ${b.client}, 5, ${`digest-${b.id}`}, '2030-01-02', '2030-01-01')`,
      ),
    ).rejects.toMatchObject({ code: "23505" });
  });

  it("lets an assigned member edit their unbilled entries and protects billed entries", async () => {
    const billed = randomUUID();
    await asSession(
      "service_role",
      (tx) => tx`INSERT INTO time_entries
      (id, org_id, project_id, user_id, description, duration_minutes, hourly_rate_cents,
        currency, billed_invoice_id, entry_date)
      VALUES (${billed}, ${a.id}, ${a.project}, ${a.member}, 'Billed work', 60, 12000, 'USD', ${a.invoice}, '2030-01-01')`,
    );
    const member = { userId: a.member, orgId: a.id };
    await expect(
      asSession(
        member,
        (tx) => tx`UPDATE time_entries SET duration_minutes = 75
      WHERE project_id = ${a.project} AND billed_invoice_id IS NULL RETURNING duration_minutes`,
      ),
    ).resolves.toEqual([{ duration_minutes: 75 }]);
    await expect(
      asSession(
        member,
        (tx) => tx`UPDATE time_entries SET duration_minutes = 75
      WHERE id = ${billed} RETURNING duration_minutes`,
      ),
    ).resolves.toEqual([]);
    await expect(
      asSession(
        { userId: a.admin, orgId: a.id },
        (tx) => tx`SELECT duration_minutes, billed_invoice_id
      FROM time_entries WHERE id = ${billed}`,
      ),
    ).resolves.toEqual([
      { duration_minutes: 60, billed_invoice_id: a.invoice },
    ]);
  });

  it("preserves legacy survey and unresolved share records", async () => {
    await expect(
      sql`SELECT org_id, score, feedback FROM csat_responses WHERE id = ${legacyCsat}`,
    ).resolves.toEqual([
      { org_id: a.id, score: 5, feedback: "Legacy response" },
    ]);
    await expect(
      sql`SELECT org_id, token FROM share_links WHERE id = ${orphanShare}`,
    ).resolves.toEqual([{ org_id: null, token: "orphan-share-fixture" }]);
    await expect(
      asSession(
        "service_role",
        (tx) => tx`SELECT org_id, project_id, client_id, score, feedback
      FROM csat_responses WHERE id IN (${crossOrgCsat}, ${otherClientCsat}) ORDER BY score`,
      ),
    ).resolves.toEqual([
      {
        org_id: null,
        project_id: a.project,
        client_id: b.client,
        score: 2,
        feedback: "Cross-org legacy response",
      },
      {
        org_id: null,
        project_id: b.project,
        client_id: secondaryClient,
        score: 3,
        feedback: "Other client legacy response",
      },
    ]);
    const responses = (session: Session) =>
      asSession(
        session,
        (tx) => tx`SELECT id, score
      FROM csat_responses WHERE id IN (${legacyCsat}, ${crossOrgCsat}, ${otherClientCsat})`,
      );
    await expect(responses({ userId: a.owner, orgId: a.id })).resolves.toEqual([
      { id: legacyCsat, score: 5 },
    ]);
    await expect(responses({ userId: b.owner, orgId: b.id })).resolves.toEqual(
      [],
    );
    await expect(responses("anon")).rejects.toMatchObject({ code: "42501" });
  });

  it("supports a durable stale reservation and independent notification recovery cursors", async () => {
    await expect(
      sql`SELECT reserved_at FROM invitations WHERE id = ${a.invite}`,
    ).resolves.toEqual([{ reserved_at: null }]);
    await sql`UPDATE invitations SET status = 'in_use', reserved_at = now() - interval '10 minutes'
      WHERE id = ${a.invite}`;
    const reserve = () =>
      asSession(
        "service_role",
        (tx) => tx`UPDATE invitations
      SET reserved_at = now() WHERE id = ${a.invite} AND status = 'in_use'
        AND (reserved_at IS NULL OR reserved_at < now() - interval '5 minutes') RETURNING id`,
      );
    const claims = await Promise.all([reserve(), reserve()]);
    expect(claims.flat()).toEqual([{ id: a.invite }]);

    await sql`UPDATE contracts SET signed_at = '2030-01-01', signed_client_email_sent_at = '2030-01-02'
      WHERE id = ${a.contract}`;
    const pending =
      () => sql`SELECT id FROM contracts WHERE status = 'signed' AND signed_at IS NOT NULL
      AND (signed_client_email_sent_at IS NULL OR signed_agency_email_sent_at IS NULL) ORDER BY signed_at, id`;
    await expect(pending()).resolves.toEqual([{ id: a.contract }]);
    await sql`UPDATE contracts SET signed_agency_email_sent_at = '2030-01-03' WHERE id = ${a.contract}`;
    await expect(pending()).resolves.toEqual([]);
  });
});
