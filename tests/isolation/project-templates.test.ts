import { readFileSync } from "node:fs";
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
import { become, resetRuntime } from "./runtime";
import { appRouter } from "@/lib/trpc/root";
import {
  hasPostgres18,
  isolationPool as sql,
  installStorageLock,
  startIsolationDatabase,
  stopIsolationDatabase,
} from "./database";
import {
  a,
  b,
  dualMember,
  outsider,
  secondaryProject,
  seedIsolationFixtures,
} from "./fixtures";

const rpc = appRouter.createCaller({
  orgId: b.id,
  userId: b.owner,
  role: "owner",
  availableOrgs: [],
});
const template = {
  name: "Website launch",
  description: "A reusable blueprint",
  milestonesJson: [{ title: "Kickoff" }],
  foldersJson: ["Deliverables"],
  checklistJson: [
    { itemKey: "brief", title: "Send brief", actionUrl: "/portal/documents" },
  ],
};
const deadline = "2030-03-01";

beforeEach(() => {
  resetRuntime();
  vi.stubEnv("UPSTASH_REDIS_REST_URL", undefined);
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it.each(["", "malformed", b.id])(
  "rejects an unselected or unverified workspace %j",
  async (orgId) => {
    become(a.owner, orgId);
    await expect(
      Promise.resolve().then(() => rpc.projectTemplates.list({})),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  },
);

it("rejects an authenticated user with no membership", async () => {
  become(outsider, a.id);
  await expect(
    Promise.resolve().then(() => rpc.projectTemplates.list({})),
  ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
});

describe.runIf(hasPostgres18)(
  "project templates and checklist on PostgreSQL 18",
  () => {
    let templateId: string;
    let foreignTemplateId: string;

    beforeAll(async () => {
      await startIsolationDatabase();
      await installStorageLock();
      await seedIsolationFixtures();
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
      const rows = await sql<{ id: string; org_id: string }[]>`
      INSERT INTO project_templates (org_id, created_by, name, description, milestones_json, folders_json, checklist_json)
      VALUES (${a.id}, ${a.owner}, ${template.name}, ${template.description}, ${JSON.stringify(template.milestonesJson)}::text::jsonb, ${JSON.stringify(template.foldersJson)}::text::jsonb, ${JSON.stringify(template.checklistJson)}::text::jsonb),
             (${b.id}, ${b.owner}, 'Tenant B blueprint', NULL, '[]', '[]', '[]')
      RETURNING id, org_id`;
      templateId = rows.find((row) => row.org_id === a.id)!.id;
      foreignTemplateId = rows.find((row) => row.org_id === b.id)!.id;
    }, 30_000);
    afterAll(stopIsolationDatabase);

    it("rejects a cached view for a different workspace or user", async () => {
      become(a.owner);
      await expect(
        rpc.projectTemplates.list({ view: { orgId: b.id, userId: a.owner } }),
      ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
      await expect(
        rpc.projectTemplates.list({ view: { orgId: a.id, userId: a.admin } }),
      ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    });

    it.each(["javascript:alert(1)", "//evil.com"])(
      "rejects unsafe action URL %j at the write boundary",
      async (actionUrl) => {
        become(a.owner);
        await expect(
          rpc.projectTemplates.create({
            ...template,
            checklistJson: [
              { itemKey: "bad-link", title: "Bad link", actionUrl },
            ],
          }),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" });
        await expect(
          rpc.projectTemplates.createChecklistItem({
            projectId: a.project,
            itemKey: "bad-link",
            title: "Bad link",
            actionUrl,
          }),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      },
    );

    it("rejects an unsafe stored action before creating any project", async () => {
      become(a.owner);
      const [stored] = await sql<{ id: string }[]>`
        INSERT INTO project_templates (org_id, created_by, name, checklist_json)
        VALUES (${a.id}, ${a.owner}, 'Unsafe prior template', '[{"itemKey":"legacy","title":"Legacy","actionUrl":"/portal/../settings"}]')
        RETURNING id`;
      expect(stored).toBeDefined();
      await expect(
        rpc.projectTemplates.instantiateProjectFromTemplate({
          templateId: stored!.id,
          clientId: a.client,
          deadline,
        }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      expect(
        await sql`SELECT id FROM projects WHERE org_id = ${a.id} AND name = 'Unsafe prior template'`,
      ).toEqual([]);
    });

    it("lets members read their workspace templates only", async () => {
      become(dualMember, b.id);
      await expect(rpc.projectTemplates.list({})).resolves.toMatchObject({
        items: [{ id: foreignTemplateId }],
      });
    });

    it.each([a.clientUser, a.member])(
      "denies all template mutations to %s",
      async (userId) => {
        become(userId, a.id);
        const methods = rpc.projectTemplates;
        const mutations = [
          () => methods.create(template),
          () => methods.update({ id: templateId, ...template }),
          () => methods.remove({ id: templateId }),
          () =>
            methods.instantiateProjectFromTemplate({
              templateId,
              clientId: a.client,
              deadline,
            }),
        ];
        for (const mutate of mutations) {
          await expect(mutate()).rejects.toMatchObject({ code: "FORBIDDEN" });
        }
        if (userId === a.clientUser) {
          await expect(methods.list({})).rejects.toMatchObject({
            code: "FORBIDDEN",
          });
        }
      },
    );

    it("lets admins create, update and remove a template", async () => {
      become(a.admin);
      const row = await rpc.projectTemplates.create(template);
      await expect(
        rpc.projectTemplates.update({
          ...template,
          id: row.id,
          name: "Updated",
        }),
      ).resolves.toMatchObject({ name: "Updated" });
      await rpc.projectTemplates.remove({ id: row.id });
      expect(
        await sql`SELECT id FROM project_templates WHERE id = ${row.id}`,
      ).toEqual([]);
    });

    it("rejects foreign template, client and project IDs", async () => {
      become(a.owner);
      const methods = rpc.projectTemplates;
      await expect(
        methods.update({ ...template, id: foreignTemplateId }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(
        methods.remove({ id: foreignTemplateId }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(
        methods.instantiateProjectFromTemplate({
          templateId: foreignTemplateId,
          clientId: a.client,
          deadline,
        }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(
        methods.instantiateProjectFromTemplate({
          templateId,
          clientId: b.client,
          deadline,
        }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(
        methods.listChecklist({ projectId: b.project }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
    });

    it("rechecks the live admin role inside instantiation", async () => {
      become(a.admin);
      await sql`UPDATE org_memberships SET role = 'member' WHERE org_id = ${a.id} AND user_id = ${a.admin}`;
      try {
        await expect(
          rpc.projectTemplates.instantiateProjectFromTemplate({
            templateId,
            clientId: a.client,
            deadline,
          }),
        ).rejects.toMatchObject({ code: "FORBIDDEN" });
      } finally {
        await sql`UPDATE org_memberships SET role = 'admin' WHERE org_id = ${a.id} AND user_id = ${a.admin}`;
      }
    });

    it.each(["archived", "revoked"] as const)(
      "rejects an %s client on instantiation",
      async (state) => {
        become(a.owner);
        await sql`UPDATE clients SET status = ${state === "revoked" ? "revoked" : "active"}, lifecycle_status = ${state === "archived" ? "archived" : "active"} WHERE id = ${a.client}`;
        try {
          await expect(
            rpc.projectTemplates.instantiateProjectFromTemplate({
              templateId,
              clientId: a.client,
              deadline,
            }),
          ).rejects.toMatchObject({ code: "NOT_FOUND" });
        } finally {
          await sql`UPDATE clients SET status = 'active', lifecycle_status = 'active' WHERE id = ${a.client}`;
        }
      },
    );

    it("creates the project, milestones, folders and custom checklist together", async () => {
      become(a.admin);
      const { id } = await rpc.projectTemplates.instantiateProjectFromTemplate({
        templateId,
        clientId: a.client,
        deadline,
      });
      expect(
        await sql`SELECT name, client_id FROM projects WHERE id = ${id}`,
      ).toEqual([{ name: "Website launch", client_id: a.client }]);
      expect(
        await sql`SELECT title FROM milestones WHERE project_id = ${id}`,
      ).toEqual([{ title: "Kickoff" }]);
      expect(
        await sql`SELECT name FROM folders WHERE project_id = ${id}`,
      ).toEqual([{ name: "Deliverables" }]);
      expect(
        await sql`SELECT item_key, action_url FROM onboarding_checklist_items WHERE project_id = ${id}`,
      ).toEqual([{ item_key: "brief", action_url: "/portal/documents" }]);
    });

    it("uses the four default steps when the blueprint has no checklist", async () => {
      become(b.owner, b.id);
      const { id } = await rpc.projectTemplates.instantiateProjectFromTemplate({
        templateId: foreignTemplateId,
        clientId: b.client,
        deadline,
      });
      const rows = await sql<
        { item_key: string }[]
      >`SELECT item_key FROM onboarding_checklist_items WHERE project_id = ${id} ORDER BY sort_order`;
      expect(rows.map((row) => row.item_key)).toEqual([
        "intake",
        "assets",
        "contract",
        "deposit",
      ]);
    });

    it("honors the workspace plan project cap", async () => {
      become(a.owner);
      await sql`INSERT INTO plan_limits (plan, max_projects, max_clients, max_storage_gb, max_members) VALUES ('starter', 1, 1, 1, 1)`;
      try {
        await expect(
          rpc.projectTemplates.instantiateProjectFromTemplate({
            templateId,
            clientId: a.client,
            deadline,
          }),
        ).rejects.toMatchObject({ code: "FORBIDDEN" });
      } finally {
        await sql`DELETE FROM plan_limits WHERE plan = 'starter'`;
      }
    });

    it("rolls back project and child rows when the final checklist insert fails", async () => {
      become(a.owner);
      await sql`ALTER TABLE onboarding_checklist_items ADD CONSTRAINT reject_rollback_fixture CHECK (title <> 'Reject rollback fixture')`;
      const row = await rpc.projectTemplates.create({
        ...template,
        checklistJson: [
          { itemKey: "rollback", title: "Reject rollback fixture" },
        ],
      });
      const counts = () => sql`SELECT
      (SELECT count(*) FROM projects WHERE org_id = ${a.id}) AS projects,
      (SELECT count(*) FROM milestones WHERE org_id = ${a.id}) AS milestones,
      (SELECT count(*) FROM folders WHERE org_id = ${a.id}) AS folders,
      (SELECT count(*) FROM onboarding_checklist_items WHERE org_id = ${a.id}) AS checklist`;
      const before = await counts();
      await expect(
        rpc.projectTemplates.instantiateProjectFromTemplate({
          templateId: row.id,
          clientId: a.client,
          deadline,
        }),
      ).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });
      expect(await counts()).toEqual(before);
    });

    it("lets a member manage items on an assigned project only", async () => {
      become(b.member, b.id);
      const fields = { itemKey: "member-write", title: "Member step" };
      const row = await rpc.projectTemplates.createChecklistItem({
        ...fields,
        projectId: b.project,
      });
      await expect(
        rpc.projectTemplates.updateChecklistItem({
          ...fields,
          id: row.id,
          projectId: b.project,
          status: "skipped",
        }),
      ).resolves.toMatchObject({ status: "skipped" });
      await rpc.projectTemplates.removeChecklistItem({
        id: row.id,
        projectId: b.project,
      });
      expect(
        await sql`SELECT id FROM onboarding_checklist_items WHERE id = ${row.id}`,
      ).toEqual([]);
      await expect(
        rpc.projectTemplates.createChecklistItem({
          ...fields,
          projectId: secondaryProject,
        }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
    });

    it("only completes a client's own pending item, once", async () => {
      become(b.owner, b.id);
      const own = await rpc.projectTemplates.createChecklistItem({
        projectId: b.project,
        itemKey: "complete",
        title: "Own item",
      });
      const skipped = await rpc.projectTemplates.createChecklistItem({
        projectId: b.project,
        itemKey: "skip",
        title: "Skipped item",
      });
      await rpc.projectTemplates.updateChecklistItem({
        projectId: b.project,
        id: skipped.id,
        itemKey: "skip",
        title: "Skipped item",
        status: "skipped",
      });
      const peer = await rpc.projectTemplates.createChecklistItem({
        projectId: secondaryProject,
        itemKey: "peer",
        title: "Peer item",
      });
      become(b.clientUser, b.id);
      const methods = rpc.projectTemplates;
      const visible = await methods.myChecklist({});
      expect(visible.items.map((item) => item.id)).toEqual(
        expect.arrayContaining([own.id, skipped.id]),
      );
      expect(visible.items).not.toContainEqual(
        expect.objectContaining({ id: peer.id }),
      );
      await expect(
        methods.completeChecklistItem({ id: peer.id }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(
        methods.completeChecklistItem({ id: skipped.id }),
      ).rejects.toMatchObject({ code: "CONFLICT" });
      const malformed = {
        id: own.id,
        title: "Renamed",
        required: false,
        status: "skipped",
      };
      await expect(
        methods.completeChecklistItem(malformed),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      await expect(
        methods.updateChecklistItem({
          ...malformed,
          projectId: b.project,
          itemKey: "complete",
          status: "pending",
        }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      const attempts = await Promise.allSettled([
        methods.completeChecklistItem({ id: own.id }),
        methods.completeChecklistItem({ id: own.id }),
      ]);
      expect(
        attempts.filter((attempt) => attempt.status === "fulfilled"),
      ).toHaveLength(1);
      await expect(
        methods.completeChecklistItem({ id: own.id }),
      ).rejects.toMatchObject({ code: "CONFLICT" });
      expect(
        await sql`SELECT status, completed_by, title, required FROM onboarding_checklist_items WHERE id = ${own.id}`,
      ).toEqual([
        {
          status: "completed",
          completed_by: b.clientUser,
          title: "Own item",
          required: true,
        },
      ]);
    });

    it("withholds checklist data and completion from archived linked clients", async () => {
      become(b.owner, b.id);
      const item = await rpc.projectTemplates.createChecklistItem({
        projectId: b.project,
        itemKey: "archive-guard",
        title: "Archived guard",
      });
      await sql`UPDATE clients SET lifecycle_status = 'archived' WHERE id = ${b.client}`;
      try {
        become(b.clientUser, b.id);
        await expect(
          rpc.projectTemplates.myChecklist({}),
        ).resolves.toMatchObject({ items: [] });
        await expect(
          rpc.projectTemplates.completeChecklistItem({ id: item.id }),
        ).rejects.toMatchObject({ code: "NOT_FOUND" });
      } finally {
        await sql`UPDATE clients SET lifecycle_status = 'active' WHERE id = ${b.client}`;
      }
    });
  },
);
