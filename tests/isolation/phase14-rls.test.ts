import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { become, integrations, resetRuntime } from "./runtime";
import { getPortalInvoice } from "@/features/portal/server/invoice-data";
import { contractsRouter } from "@/features/contracts/server/router";
import { createOrganizationInDb } from "@/features/onboarding/server/mutations";
import { deleteProject } from "@/features/projects/server/mutations";
import { statusDigestsRouter } from "@/features/status-digests/server/router";
import { getOrgMemberships } from "@/lib/auth/getOrgMemberships";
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
  outsider,
  secondaryClient,
  secondaryProject,
  seedIsolationFixtures,
} from "./fixtures";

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

async function applyMigration(file: string) {
  const connection = await sql.reserve();
  try {
    await connection.unsafe(
      readFileSync(
        new URL(`../../supabase/migrations/${file}`, import.meta.url),
        "utf8",
      ),
    );
    // A legacy policy reapply must not undo the final release privilege cutover.
    if (file === "phase14-security-polish-rls.sql") {
      await connection.unsafe(
        readFileSync(
          new URL(
            "../../supabase/migrations/phase15-release-security-hardening.sql",
            import.meta.url,
          ),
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
}

const member = { userId: b.member, orgId: b.id };
const owner = { userId: b.owner, orgId: b.id };
const assignedDraft = randomUUID();
const unassignedDraft = randomUUID();
const yearOneDraft = randomUUID();
const yearTwentyDraft = randomUUID();
const storedSlack = "fixture-encrypted-slack-envelope";
const oldRevision = "2100-01-01 12:30:00.123456+00";

function insertDraft(projectId: string, clientId: string, createdBy: string) {
  return (tx: TransactionSql) => tx`INSERT INTO status_digests
    (org_id, project_id, client_id, period_start, period_end, summary_markdown, created_by, status)
    VALUES (${b.id}, ${projectId}, ${clientId}, '2030-02-01', '2030-02-07', 'New draft', ${createdBy}, 'draft')
    RETURNING project_id`;
}

function insertActivity(eventType: string, metadata: object) {
  return async (tx: TransactionSql) => {
    const result =
      await tx`INSERT INTO activity_logs (org_id, project_id, actor_id, event_type, metadata)
      VALUES (${b.id}, ${b.project}, ${b.member}, ${eventType}, ${JSON.stringify(metadata)}::jsonb)`;
    return result.count;
  };
}

describe.runIf(hasPostgres18)("Phase 14 RLS upgrade", () => {
  beforeAll(async () => {
    await startIsolationDatabase({ releaseHardening: false });
    await installStorageLock();
    await applyMigration("phase13-p4-features-rls.sql");
    await seedIsolationFixtures();
    await sql`INSERT INTO invoices (org_id, project_id, client_id, number, status, amount_cents)
      VALUES (${b.id}, ${b.project}, ${b.client}, 3, 'draft', 100),
        (${b.id}, ${b.project}, ${b.client}, 4, 'overdue', 100),
        (${b.id}, ${b.project}, ${b.client}, 5, 'paid', 100)`;
    await sql`INSERT INTO status_digests
      (id, org_id, project_id, client_id, period_start, period_end, summary_markdown, created_by, updated_at)
      VALUES (${assignedDraft}, ${b.id}, ${b.project}, ${b.client}, '2030-01-01', '2030-01-07', 'Original draft', ${b.owner}, ${oldRevision}),
        (${unassignedDraft}, ${b.id}, ${secondaryProject}, ${secondaryClient}, '2030-01-01', '2030-01-07', 'Other project', ${b.owner}, 'infinity'),
        (${yearOneDraft}, ${a.id}, ${a.project}, ${a.client}, '2030-01-01', '2030-01-07', 'Year 0001', ${a.owner}, '0001-01-01 00:00:00+00'),
        (${yearTwentyDraft}, ${a.id}, ${a.project}, ${a.client}, '2030-01-08', '2030-01-14', 'Year 0020', ${a.owner}, '0020-01-01 00:00:00+00')`;
    await sql`UPDATE organizations SET slack_webhook_url = ${storedSlack} WHERE id = ${b.id}`;

    // Exercise existing whole-table and column privileges before the upgrade.
    await sql.unsafe(`
      GRANT SELECT, INSERT, UPDATE ON public.organizations TO anon;
      GRANT SELECT (slack_webhook_url), INSERT (slack_webhook_url), UPDATE (slack_webhook_url)
        ON public.organizations TO PUBLIC;
      GRANT INSERT ON public.activity_logs TO anon;
    `);
    await applyMigration("phase14-security-polish-rls.sql");
    await applyMigration("phase14-security-polish-rls.sql");
    integrations.useDatabaseMemberships = true;
  }, 30_000);
  afterAll(async () => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    await stopIsolationDatabase();
  });

  it("hides draft invoices from the direct client session", async () => {
    await expect(
      asSession(
        { userId: b.clientUser },
        (tx) => tx`SELECT status FROM invoices ORDER BY number`,
      ),
    ).resolves.toEqual([
      { status: "sent" },
      { status: "overdue" },
      { status: "paid" },
    ]);
  });

  it.each([b.owner, b.admin, b.member])(
    "keeps team draft invoices visible for %s",
    async (userId) => {
      await expect(
        asSession(
          { userId },
          (tx) =>
            tx`SELECT status FROM invoices WHERE org_id = ${b.id} AND number = 3`,
        ),
      ).resolves.toEqual([{ status: "draft" }]);
    },
  );

  it("shows a member only the assigned project's digest", async () => {
    await expect(
      asSession(member, (tx) => tx`SELECT id FROM status_digests`),
    ).resolves.toEqual([{ id: assignedDraft }]);
    await expect(
      asSession(owner, (tx) => tx`SELECT id FROM status_digests`),
    ).resolves.toEqual(
      expect.arrayContaining([{ id: assignedDraft }, { id: unassignedDraft }]),
    );
  });

  it("rejects member inserts for an unassigned project", async () => {
    await expect(
      asSession(
        member,
        insertDraft(secondaryProject, secondaryClient, b.member),
      ),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("allows member inserts for an assigned project", async () => {
    await expect(
      asSession(member, insertDraft(b.project, b.client, b.member)),
    ).resolves.toEqual([{ project_id: b.project }]);
  });

  it("filters member updates and deletes for an unassigned project", async () => {
    const counts = await asSession(member, async (tx) => [
      (
        await tx`UPDATE status_digests SET summary_markdown = 'Blocked' WHERE id = ${unassignedDraft}`
      ).count,
      (await tx`DELETE FROM status_digests WHERE id = ${unassignedDraft}`)
        .count,
    ]);
    expect(counts).toEqual([0, 0]);
  });

  it("advances the database revision for direct draft edits in the same transaction", async () => {
    const revisions = await asSession(member, async (tx) => {
      await tx`SET LOCAL TIME ZONE 'UTC'`;
      const [first] =
        await tx`UPDATE status_digests SET summary_markdown = 'Edited draft'
        WHERE id = ${assignedDraft} RETURNING updated_at::text AS revision`;
      const [second] =
        await tx`UPDATE status_digests SET change_orders_json = '["Revised order"]', updated_at = '-infinity'
        WHERE id = ${assignedDraft} RETURNING updated_at::text AS revision`;
      return [first?.revision, second?.revision];
    });
    expect(revisions).toEqual([
      "2100-01-01 12:30:00.124456+00",
      "2100-01-01 12:30:00.125456+00",
    ]);
  });

  it.each([
    {
      id: unassignedDraft,
      org: b,
      summary: "Other project",
      legacy: "infinity",
    },
    { id: yearOneDraft, org: a, summary: "Year 0001", legacy: "year 0001" },
    { id: yearTwentyDraft, org: a, summary: "Year 0020", legacy: "year 0020" },
  ])(
    "repairs the $legacy revision so the app can list and edit the draft",
    async ({ id, org, summary }) => {
      const [stored] = await sql`SELECT
      updated_at BETWEEN now() - interval '1 hour' AND now() AS repaired
      FROM status_digests WHERE id = ${id}`;
      expect(stored).toEqual({ repaired: true });

      resetRuntime();
      become(org.owner, org.id);
      const rpc = statusDigestsRouter.createCaller({
        userId: org.owner,
        orgId: org.id,
        role: "owner",
        availableOrgs: [],
      });
      const list = () => rpc.listTeam({ digestId: id });
      const [before] = (await list()).items;
      expect(before).toMatchObject({ id, summaryMarkdown: summary });

      const edited = await rpc.edit({
        id,
        revision: before!.revision,
        summaryMarkdown: "Updated legacy draft",
        changeOrders: [],
      });
      expect(Date.parse(edited.revision)).toBeGreaterThan(
        Date.parse(before!.revision),
      );
      const [after] = (await list()).items;
      expect(after).toMatchObject({
        id,
        revision: edited.revision,
        summaryMarkdown: "Updated legacy draft",
      });
    },
  );

  it("sets the initial draft revision using the database clock", async () => {
    await expect(
      asSession(
        member,
        (tx) => tx`INSERT INTO status_digests
      (org_id, project_id, client_id, period_start, period_end, summary_markdown, created_by, updated_at)
      VALUES (${b.id}, ${b.project}, ${b.client}, '2030-03-01', '2030-03-07', 'New draft', ${b.member}, 'infinity')
      RETURNING updated_at = now() AS server_timestamp`,
      ),
    ).resolves.toEqual([{ server_timestamp: true }]);
  });

  it.each([member, "anon"] as const)(
    "rejects delivery metadata from %j",
    async (session) => {
      await expect(
        asSession(
          session,
          insertActivity("project_created", {
            entity_type: "status_digest",
            entity_id: assignedDraft,
          }),
        ),
      ).rejects.toMatchObject({ code: "42501" });
    },
  );

  it.each([
    "email_attempt",
    "email_sent",
    "email_suppressed",
    "email_failed",
    "email_unknown",
  ])(
    "rejects the delivery action %s even without the metadata key",
    async (action) => {
      await expect(
        asSession(member, insertActivity(action, {})),
      ).rejects.toMatchObject({ code: "42501" });
    },
  );

  it("allows ordinary authenticated logs and service-role delivery entries", async () => {
    await expect(
      asSession(member, insertActivity("project_created", {})),
    ).resolves.toBe(1);
    await expect(
      asSession(
        "service_role",
        insertActivity("email_attempt", {
          entity_type: "status_digest",
          entity_id: assignedDraft,
        }),
      ),
    ).resolves.toBe(1);
  });

  it.each([b.owner, b.admin, b.member, b.clientUser])(
    "keeps safe org columns readable for %s",
    async (userId) => {
      const session = { userId, orgId: b.id };
      await expect(
        asSession(
          session,
          (tx) =>
            tx`SELECT slack_webhook_url FROM organizations WHERE id = ${b.id}`,
        ),
      ).rejects.toMatchObject({ code: "42501" });
      await expect(
        asSession(
          session,
          (tx) =>
            tx`SELECT id, name, plan FROM organizations WHERE id = ${b.id}`,
        ),
      ).resolves.toEqual([{ id: b.id, name: b.name, plan: "starter" }]);
    },
  );

  it("blocks anonymous Slack reads even when the old table grant existed", async () => {
    await expect(
      asSession(
        "anon",
        (tx) => tx`SELECT
      has_column_privilege(current_user, 'public.organizations', 'slack_webhook_url', 'SELECT') AS can_read`,
      ),
    ).resolves.toEqual([{ can_read: false }]);
    await expect(
      asSession(
        "anon",
        (tx) =>
          tx`SELECT slack_webhook_url FROM organizations WHERE id = ${b.id}`,
      ),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("allows safe owner updates and reserves Slack writes for the service", async () => {
    await expect(
      asSession(
        owner,
        (tx) =>
          tx`UPDATE organizations SET name = name WHERE id = ${b.id} RETURNING id`,
      ),
    ).resolves.toEqual([{ id: b.id }]);
    await expect(
      asSession(
        owner,
        (tx) =>
          tx`UPDATE organizations SET slack_webhook_url = 'blocked' WHERE id = ${b.id}`,
      ),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      asSession(
        owner,
        (
          tx,
        ) => tx`INSERT INTO organizations (name, slug, owner_id, slack_webhook_url)
      VALUES ('Blocked', 'blocked-slack', ${b.owner}, 'blocked')`,
      ),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      asSession(
        "service_role",
        (tx) =>
          tx`SELECT slack_webhook_url FROM organizations WHERE id = ${b.id}`,
      ),
    ).resolves.toEqual([{ slack_webhook_url: storedSlack }]);
    await expect(
      asSession(
        "service_role",
        (tx) => tx`UPDATE organizations SET slack_webhook_url = 'new-envelope'
      WHERE id = ${b.id} RETURNING slack_webhook_url`,
      ),
    ).resolves.toEqual([{ slack_webhook_url: "new-envelope" }]);
  });

  it("loads workspace membership with only the organization fields needed by auth", async () => {
    await expect(getOrgMemberships(b.clientUser)).resolves.toEqual([
      {
        orgId: b.id,
        role: "client",
        organization: { id: b.id, name: b.name, slug: "org-b" },
      },
    ]);
  });

  it("loads a sent portal invoice with the organization's payment fields", async () => {
    const { invoice } =
      (await getPortalInvoice(
        { userId: b.clientUser, orgId: b.id },
        b.invoice,
      )) ?? {};
    expect(invoice?.id).toBe(b.invoice);
    expect(invoice?.organization).toEqual({
      name: b.name,
      stripeOnboardingComplete: false,
    });
  });

  it("inserts the organization and owner membership through onboarding", async () => {
    const { id, slug } = await createOrganizationInDb(
      outsider,
      "Phase 14 onboarding",
    );
    await expect(getOrgMemberships(outsider)).resolves.toEqual([
      {
        orgId: id,
        role: "owner",
        organization: { id, name: "Phase 14 onboarding", slug },
      },
    ]);
  });

  it("loads the contract organization and uses it when sending the draft", async () => {
    resetRuntime();
    become(b.owner, b.id);
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://clientspace.example.invalid");
    const rpc = contractsRouter.createCaller({
      ...owner,
      role: "owner",
      availableOrgs: [],
    });
    const contractId = randomUUID();
    await sql`INSERT INTO contracts (id, org_id, client_id, title, body_html, body_plain_text, status)
      VALUES (${contractId}, ${b.id}, ${b.client}, 'Draft agreement', '<p>Terms</p>', 'Terms', 'draft')`;
    await expect(rpc.getById({ contractId })).resolves.toMatchObject({
      organization: { id: b.id, name: b.name, logoUrl: null },
    });
    await expect(rpc.sendToClient({ contractId })).resolves.toMatchObject({
      ok: true,
      emailDelivered: true,
    });
    expect(integrations.send).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: `${b.name} sent you a contract: Draft agreement`,
      }),
    );
  });

  it.each([a.owner, a.admin])(
    "lets %s delete a project with a CSAT response after row locks",
    async (userId) => {
      const projectId = randomUUID();
      await sql`INSERT INTO projects (id, org_id, client_id, name, description, deadline)
      VALUES (${projectId}, ${a.id}, ${a.client}, 'Disposable project', '', '2030-01-01')`;
      await asSession(
        "service_role",
        (
          tx,
        ) => tx`INSERT INTO csat_responses (org_id, project_id, client_id, score)
      VALUES (${a.id}, ${projectId}, ${a.client}, 4)`,
      );
      await expect(
        deleteProject({ orgId: a.id, userId }, projectId),
      ).resolves.toEqual({ id: projectId });
      await expect(
        sql`SELECT id FROM csat_responses WHERE project_id = ${projectId}`,
      ).resolves.toEqual([]);
    },
  );
});
