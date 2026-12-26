import { become, resetRuntime } from "./runtime";
import { readFileSync } from "node:fs";
import * as nextHeaders from "next/headers";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { appRouter } from "@/lib/trpc/root";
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
  foreignInvoice,
  outsider,
  secondaryClient,
  secondaryProject,
  seedIsolationFixtures,
} from "./fixtures";

const rpc = appRouter.createCaller({
  orgId: b.id,
  userId: b.owner,
  role: "owner",
  availableOrgs: [],
});
const attention = () => rpc.portalHub.attention();
const timeline = (page = 1) => rpc.portalHub.timeline({ page });

beforeEach(resetRuntime);
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it.each([
  [null, a.id],
  [outsider, a.id],
  [a.clientUser, ""],
  [a.clientUser, "malformed"],
  [a.clientUser, b.id],
])("denies an unverified workspace for %s in %s", async (userId, orgId) => {
  become(userId, orgId);
  await expect(attention()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  await expect(timeline()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
});

it.each([a.owner, a.admin, a.member, dualClient])(
  "denies team access in the selected organization for %s",
  async (userId) => {
    become(userId, a.id);
    await expect(attention()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(timeline()).rejects.toMatchObject({ code: "FORBIDDEN" });
  },
);

function fixtureId(offset: number) {
  return `10000000-0000-4000-8000-${String(500 + offset).padStart(12, "0")}`;
}

const hidden = "private-marker";

async function seedHub() {
  for (const [i, fixture] of [
    { org: a, clientId: a.client, projectId: a.project, userId: a.clientUser },
    { org: b, clientId: b.client, projectId: b.project, userId: b.clientUser },
    {
      org: b,
      clientId: secondaryClient,
      projectId: secondaryProject,
      userId: dualClient,
    },
  ].entries()) {
    const { org, clientId, projectId, userId } = fixture;
    await sql`INSERT INTO message_threads (id, org_id, client_id, project_id, subject, created_by)
      VALUES (${fixtureId(i)}, ${org.id}, ${clientId}, ${projectId}, ${`Thread ${i}`}, ${org.owner})`;
    await sql`INSERT INTO messages (org_id, thread_id, sender_id, sender_role, body, created_at) VALUES
      (${org.id}, ${fixtureId(i)}, ${org.owner}, 'team', ${hidden}, '2030-01-01T10:00Z'),
      (${org.id}, ${fixtureId(i)}, ${org.owner}, 'team', ${hidden}, '2030-01-01T11:00Z'),
      (${org.id}, ${fixtureId(i)}, ${userId}, 'client', ${hidden}, '2030-01-01T12:00Z')`;
    await sql`INSERT INTO onboarding_checklist_items (id, org_id, project_id, client_id, item_key, title, description)
      VALUES (${fixtureId(i + 3)}, ${org.id}, ${projectId}, ${clientId}, 'brief', ${`Checklist ${i}`}, ${hidden})`;
    await sql`INSERT INTO contracts
      (id, org_id, project_id, client_id, title, status, signing_token, signing_token_expires_at, body_html)
      VALUES (${fixtureId(i + 6)}, ${org.id}, ${projectId}, ${clientId}, ${`Contract ${i}`}, 'sent',
        ${`${hidden}-token-${i}`}, statement_timestamp() + interval '1 day', ${hidden})`;
  }
  await sql`INSERT INTO assets (id, org_id, project_id, name, type, deleted_at) VALUES
    (${fixtureId(9)}, ${b.id}, ${secondaryProject}, 'Other client file', 'application/pdf', NULL),
    (${fixtureId(12)}, ${a.id}, ${a.project}, ${hidden}, 'application/pdf', now())`;
  await sql`INSERT INTO projects (id, org_id, client_id, name, description, status, deadline)
    VALUES (${fixtureId(18)}, ${a.id}, ${a.client}, 'Archived project', ${hidden}, 'archived', '2030-01-01')`;
  await sql`INSERT INTO milestones (id, org_id, project_id, title, "order") VALUES
    (${fixtureId(10)}, ${b.id}, ${secondaryProject}, 'Other client milestone', 1),
    (${fixtureId(17)}, ${a.id}, ${fixtureId(18)}, 'Archived project milestone', 1)`;
}

async function seedPrivacyCases() {
  await sql`UPDATE milestones SET description = ${hidden}, sub_tasks = ${JSON.stringify([hidden])}::jsonb WHERE id = ${a.milestone}`;
  await sql`UPDATE projects SET budget = 987654 WHERE id = ${a.project}`;
  await sql`INSERT INTO message_read_states (org_id, thread_id, user_id, last_read_at)
    VALUES (${a.id}, ${fixtureId(0)}, ${a.clientUser}, '2030-01-01T10:00Z')`;
  // Model a reply posted before this user switched from the team to the client role.
  await sql.begin(async (tx) => {
    await tx`UPDATE org_memberships SET role = 'member'
      WHERE org_id = ${a.id} AND user_id = ${a.clientUser}`;
    await tx`INSERT INTO messages (org_id, thread_id, sender_id, sender_role, body, created_at)
      VALUES (${a.id}, ${fixtureId(0)}, ${a.clientUser}, 'team', ${hidden}, '2030-01-01T13:00Z')`;
    await tx`UPDATE org_memberships SET role = 'client'
      WHERE org_id = ${a.id} AND user_id = ${a.clientUser}`;
  });
  await sql`INSERT INTO invoices (id, org_id, client_id, number, status, currency, amount_cents, notes) VALUES
    (${fixtureId(11)}, ${a.id}, ${a.client}, 2, 'overdue', 'EUR', 2000, ${hidden}),
    (${fixtureId(13)}, ${a.id}, ${a.client}, 3, 'draft', 'EUR', 5000, ${hidden}),
    (${fixtureId(14)}, ${a.id}, ${a.client}, 4, 'paid', 'EUR', 5000, ${hidden}),
    (${fixtureId(15)}, ${a.id}, ${a.client}, 5, 'sent', 'USD', 300, ${hidden})`;
  await sql`INSERT INTO contracts
    (id, org_id, client_id, project_id, title, status, signing_token, signing_token_expires_at, signed_at) VALUES
    (${fixtureId(19)}, ${a.id}, ${a.client}, NULL, ${hidden}, 'draft', NULL, NULL, NULL),
    (${fixtureId(20)}, ${a.id}, ${a.client}, NULL, 'Viewed contract', 'viewed', ${`${hidden}-elapsed`}, now() - interval '1 day', NULL),
    (${fixtureId(21)}, ${a.id}, ${a.client}, NULL, ${hidden}, 'sent', NULL, NULL, now()),
    (${fixtureId(22)}, ${b.id}, ${b.client}, ${secondaryProject}, ${hidden}, 'sent', NULL, NULL, NULL)`;
  await sql`INSERT INTO onboarding_checklist_items
    (org_id, project_id, client_id, item_key, title, required, status, completed_at) VALUES
    (${a.id}, ${a.project}, ${a.client}, 'optional', ${hidden}, false, 'pending', NULL),
    (${a.id}, ${a.project}, ${a.client}, 'completed', ${hidden}, true, 'completed', now()),
    (${a.id}, ${a.project}, ${a.client}, 'skipped', ${hidden}, true, 'skipped', NULL)`;
}

describe.skipIf(!hasPostgres18)("persisted portal hub", () => {
  beforeAll(async () => {
    await startIsolationDatabase();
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
    } finally {
      connection.release();
    }
    await seedIsolationFixtures();
    await seedHub();
    await seedPrivacyCases();
  }, 30_000);

  afterAll(stopIsolationDatabase);

  it("isolates Client A from the other organization across all six lists", async () => {
    become(a.clientUser, a.id);
    const hub = await attention();
    expect(hub.files?.items.map(({ id }) => id)).toEqual([a.asset]);
    expect(hub.contracts?.items.map(({ id }) => id).sort()).toEqual(
      [fixtureId(6), fixtureId(20)].sort(),
    );
    expect(hub.invoices?.items.map(({ id }) => id).sort()).toEqual(
      [a.invoice, fixtureId(11), fixtureId(15)].sort(),
    );
    expect(hub.messages?.items.map(({ id }) => id)).toEqual([fixtureId(0)]);
    expect(hub.checklist?.items.map(({ id }) => id)).toEqual([fixtureId(3)]);
    const result = await timeline();
    expect(result.items.map(({ id }) => id)).toEqual([a.milestone]);
  });

  it.each([
    [b.clientUser, b.asset, b.invoice, b.milestone, 1],
    [dualClient, fixtureId(9), foreignInvoice, fixtureId(10), 2],
  ])(
    "isolates linked clients within the same organization for %s",
    async (userId, asset, invoice, milestone, i) => {
      become(userId, b.id);
      const hub = await attention();
      expect(hub.files?.items.map(({ id }) => id)).toEqual([asset]);
      expect(hub.contracts?.items.map(({ id }) => id)).toEqual([
        fixtureId(i + 6),
      ]);
      expect(hub.invoices?.items.map(({ id }) => id)).toEqual([invoice]);
      expect(hub.messages?.items.map(({ id }) => id)).toEqual([fixtureId(i)]);
      expect(hub.checklist?.items.map(({ id }) => id)).toEqual([
        fixtureId(i + 3),
      ]);
      expect((await timeline()).items.map(({ id }) => id)).toEqual([milestone]);
    },
  );

  it("uses the verified custom domain workspace when the workspace cookie points elsewhere", async () => {
    vi.spyOn(nextHeaders, "headers").mockResolvedValue(
      new Headers({
        authorization: "Bearer isolation-fixture",
        "x-org-id": b.id,
      }),
    );
    become(dualClient, a.id);
    expect((await attention()).contracts?.items.map(({ id }) => id)).toEqual([
      fixtureId(8),
    ]);
    expect((await timeline()).items.map(({ id }) => id)).toEqual([
      fixtureId(10),
    ]);
  });

  it("returns only safe metadata and a signability hint for unsigned contracts", async () => {
    become(a.clientUser, a.id);
    const hub = await attention();
    expect(hub.contracts?.items).toEqual([
      {
        id: fixtureId(20),
        title: "Viewed contract",
        status: "viewed",
        hasActiveSigningLink: false,
      },
      {
        id: fixtureId(6),
        title: "Contract 0",
        status: "sent",
        hasActiveSigningLink: true,
      },
    ]);
    const projectTimeline = await timeline();
    expect(projectTimeline.items).toEqual([
      {
        id: a.milestone,
        projectId: a.project,
        projectName: a.name,
        title: a.name,
        status: "todo",
        startDate: null,
        dueDate: null,
        completedAt: null,
      },
    ]);
    expect(JSON.stringify({ hub, projectTimeline })).not.toMatch(
      /private-marker|987654|budget|description|signingToken|notes|hourlyRate|subTasks/,
    );
  });

  it("counts unread replies from others even when the viewer previously posted as team", async () => {
    become(a.clientUser, a.id);
    const result = (await attention()).messages;
    expect(result?.unreadCount).toBe(1);
    expect(result?.items).toEqual([
      { id: fixtureId(0), subject: "Thread 0", unreadCount: 1 },
    ]);
  });

  it("sums open invoice amounts separately per currency, including rows outside the preview", async () => {
    become(a.clientUser, a.id);
    await sql`INSERT INTO invoices (org_id, client_id, number, status, currency, amount_cents)
      SELECT ${a.id}, ${a.client}, n, 'sent', 'EUR', 100 FROM generate_series(41, 46) n`;
    try {
      const result = (await attention()).invoices;
      expect(result?.items).toHaveLength(5);
      expect(result?.hasMore).toBe(true);
      expect(result?.totals).toEqual([
        { currency: "EUR", cents: 2600 },
        { currency: "USD", cents: 1500 },
      ]);
    } finally {
      await sql`DELETE FROM invoices WHERE org_id = ${a.id} AND number BETWEEN 41 AND 46`;
    }
  });

  it("keeps scheduled start dates and completed states from legacy milestones", async () => {
    become(a.clientUser, a.id);
    await sql`UPDATE milestones
      SET completed = true, completed_at = '2029-12-02T12:00Z', start_date = '2029-12-01'
      WHERE id = ${a.milestone}`;
    try {
      expect((await timeline()).items).toMatchObject([
        {
          id: a.milestone,
          status: "done",
          completedAt: new Date("2029-12-02T12:00Z"),
          startDate: "2029-12-01",
        },
      ]);
    } finally {
      await sql`UPDATE milestones SET completed = false, completed_at = NULL, start_date = NULL
        WHERE id = ${a.milestone}`;
    }
  });

  it("pages a project's milestones without repeating or dropping rows", async () => {
    become(a.clientUser, a.id);
    await sql`INSERT INTO milestones (org_id, project_id, title, "order")
      SELECT ${a.id}, ${a.project}, 'Milestone ' || n, n FROM generate_series(2, 32) n`;
    try {
      const first = await timeline();
      const second = await timeline(2);
      expect(first.hasMore).toBe(true);
      expect(second.hasMore).toBe(false);
      const names = [...first.items, ...second.items].map(({ title }) => title);
      expect(names).toEqual([
        a.name,
        ...Array.from({ length: 31 }, (_, i) => `Milestone ${i + 2}`),
      ]);
    } finally {
      await sql`DELETE FROM milestones WHERE org_id = ${a.id} AND project_id = ${a.project} AND "order" > 1`;
    }
  });

  it("keeps the successful categories when another query fails", async () => {
    become(a.clientUser, a.id);
    await sql`REVOKE SELECT ON TABLE public.assets FROM authenticated`;
    try {
      const result = await attention();
      expect(result.files).toBeNull();
      expect(result.messages?.unreadCount).toBe(1);
      expect(result.contracts?.items).toHaveLength(2);
    } finally {
      await sql`GRANT SELECT ON TABLE public.assets TO authenticated`;
    }
  });

  it("denies archived or revoked clients and stale memberships", async () => {
    become(a.clientUser, a.id);
    async function expectDenied() {
      await expect(attention()).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(timeline()).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    try {
      await sql`UPDATE clients SET lifecycle_status = 'archived' WHERE id = ${a.client}`;
      await expectDenied();
      await sql`UPDATE clients SET lifecycle_status = 'active', status = 'revoked' WHERE id = ${a.client}`;
      await expectDenied();
      await sql`UPDATE clients SET status = 'active' WHERE id = ${a.client}`;
      await sql`DELETE FROM org_memberships WHERE org_id = ${a.id} AND user_id = ${a.clientUser}`;
      await expectDenied();
    } finally {
      await sql`UPDATE clients SET lifecycle_status = 'active', status = 'active' WHERE id = ${a.client}`;
      await sql`INSERT INTO org_memberships (org_id, user_id, role)
        VALUES (${a.id}, ${a.clientUser}, 'client') ON CONFLICT DO NOTHING`;
    }
  });
});
