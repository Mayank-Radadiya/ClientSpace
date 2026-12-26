import { become, resetRuntime } from "./runtime";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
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
import * as databaseClient from "@/db/createDrizzleClient";
import { appRouter } from "@/lib/trpc/root";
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
  dualMember,
  secondaryProject,
  seedIsolationFixtures,
} from "./fixtures";

const rpc = appRouter.createCaller({
  orgId: a.id,
  userId: a.owner,
  role: "owner",
  availableOrgs: [],
}).contractTemplates;
const template = { name: "Agreement", bodyHtml: "<p>{{client.company}}</p>" };
const clause = {
  title: "Payment terms",
  category: "Fees",
  bodyHtml: "<p>Thirty days.</p>",
};
const templateId = randomUUID();
const clauseId = randomUUID();
const draftInput = { templateId, clientId: a.client };
const archivedClientId = randomUUID();
const revokedClientId = randomUUID();

function writes() {
  return [
    () => rpc.createTemplate(template),
    () => rpc.updateTemplate({ id: templateId, ...template }),
    () => rpc.deleteTemplate({ id: templateId }),
    () => rpc.createClause(clause),
    () => rpc.updateClause({ id: clauseId, ...clause }),
    () => rpc.deleteClause({ id: clauseId }),
    () => rpc.createContractFromTemplate(draftInput),
  ];
}

beforeEach(() => {
  resetRuntime();
  expect(Object.keys(appRouter._def.procedures)).toContain(
    "contractTemplates.listTemplates",
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it.each([
  [a.clientUser, a.id],
  [dualClient, b.id],
])(
  "denies all procedures in an active client workspace",
  async (userId, orgId) => {
    become(userId, orgId);
    const calls = [
      () => rpc.listTemplates({}),
      () => rpc.listClauses({}),
      () => rpc.getTemplate({ id: templateId }),
      () => rpc.getClause({ id: clauseId }),
      () => rpc.listClients({}),
      () => rpc.listProjects({ clientId: a.client }),
      () => rpc.preview({ templateId, clientId: a.client }),
      ...writes(),
    ];
    expect(
      Object.keys(appRouter._def.procedures).filter((path) =>
        path.startsWith("contractTemplates."),
      ),
    ).toHaveLength(calls.length);
    for (const call of calls)
      await expect(call()).rejects.toMatchObject({ code: "FORBIDDEN" });
  },
);

it.each([
  [a.member, a.id],
  [dualMember, b.id],
])(
  "denies library and draft mutations in an active member workspace",
  async (userId, orgId) => {
    become(userId, orgId);
    for (const call of writes())
      await expect(call()).rejects.toMatchObject({ code: "FORBIDDEN" });
  },
);

it.each([b.id, "", "invalid-workspace"])(
  "rejects stale or invalid explicit workspace %s",
  async (orgId) => {
    become(a.owner, orgId);
    await expect(rpc.listTemplates({})).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    await expect(rpc.createTemplate(template)).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  },
);

describe.runIf(hasPostgres18)(
  "contract template library on PostgreSQL 18",
  () => {
    beforeAll(async () => {
      await startIsolationDatabase();
      const phase13 = readFileSync(
        new URL(
          "../../supabase/migrations/phase13-p4-features-rls.sql",
          import.meta.url,
        ),
        "utf8",
      );
      const connection = await sql.reserve();
      try {
        await connection.unsafe(phase13);
      } catch (error) {
        await connection`ROLLBACK`;
        throw error;
      } finally {
        connection.release();
      }
      await seedIsolationFixtures();
      await sql`INSERT INTO clients (id, org_id, email, status, lifecycle_status)
      VALUES (${archivedClientId}, ${b.id}, 'archived@example.invalid', 'active', 'archived'),
        (${revokedClientId}, ${b.id}, 'revoked@example.invalid', 'revoked', 'active')`;
    }, 30_000);
    afterAll(stopIsolationDatabase);

    it("isolates library rows, preview and draft reads across a dual-organization user's active org", async () => {
      become(b.owner, b.id);
      const foreignTemplate = await rpc.createTemplate(template);
      const foreignClause = await rpc.createClause(clause);
      try {
        become(dualMember, a.id);
        expect((await rpc.listTemplates({})).items).not.toContainEqual(
          expect.objectContaining({ id: foreignTemplate.id }),
        );
        expect((await rpc.listClauses({})).items).not.toContainEqual(
          expect.objectContaining({ id: foreignClause.id }),
        );
        expect((await rpc.listClients({})).items).not.toContainEqual(
          expect.objectContaining({ id: b.client }),
        );
        for (const call of [
          () => rpc.getTemplate({ id: foreignTemplate.id }),
          () => rpc.getClause({ id: foreignClause.id }),
          () => rpc.updateTemplate({ id: foreignTemplate.id, ...template }),
          () => rpc.updateClause({ id: foreignClause.id, ...clause }),
          () => rpc.deleteTemplate({ id: foreignTemplate.id }),
          () => rpc.deleteClause({ id: foreignClause.id }),
          () => rpc.preview({ templateId: foreignTemplate.id }),
          () =>
            rpc.createContractFromTemplate({
              templateId: foreignTemplate.id,
              clientId: a.client,
            }),
        ])
          await expect(call()).rejects.toMatchObject({ code: "NOT_FOUND" });

        become(dualMember, b.id);
        await expect(
          rpc.getTemplate({ id: foreignTemplate.id }),
        ).resolves.toMatchObject({ name: template.name });
        await expect(
          rpc.getClause({ id: foreignClause.id }),
        ).resolves.toMatchObject({ title: clause.title });
        await expect(
          rpc.preview({ templateId: foreignTemplate.id, clientId: b.client }),
        ).resolves.toMatchObject({ html: "<p>Org B</p>" });
      } finally {
        become(b.owner, b.id);
        await rpc.deleteClause({ id: foreignClause.id });
        await rpc.deleteTemplate({ id: foreignTemplate.id });
      }
    });

    it("sanitizes both template and clause saves and re-derives variable metadata", async () => {
      become(a.owner, a.id);
      const unsafeBody =
        '<p onclick="bad()">Hello {{client.contact}}</p><script>bad()</script><img src=x>';
      const created = await rpc.createTemplate({
        ...template,
        bodyHtml: unsafeBody,
      });
      const createdClause = await rpc.createClause({
        ...clause,
        bodyHtml: unsafeBody,
      });
      await expect(rpc.getTemplate({ id: created.id })).resolves.toMatchObject({
        bodyHtml: "<p>Hello {{client.contact}}</p>",
        variables: ["client.contact"],
      });
      await expect(
        rpc.getClause({ id: createdClause.id }),
      ).resolves.toMatchObject({ bodyHtml: "<p>Hello {{client.contact}}</p>" });
      expect(
        await sql`SELECT body_html, variables_json FROM contract_templates WHERE id = ${created.id}`,
      ).toEqual([
        {
          body_html: "<p>Hello {{client.contact}}</p>",
          variables_json: ["client.contact"],
        },
      ]);
      await rpc.updateTemplate({
        id: created.id,
        ...template,
        bodyHtml: "<script>bad()</script><p>{{today}}</p>",
      });
      await rpc.updateClause({
        id: createdClause.id,
        ...clause,
        bodyHtml: "<img src=x><p>Revised</p>",
      });
      expect(
        await sql`SELECT body_html, variables_json FROM contract_templates WHERE id = ${created.id}`,
      ).toEqual([{ body_html: "<p>{{today}}</p>", variables_json: ["today"] }]);
      expect(
        await sql`SELECT body_html FROM contract_clauses WHERE id = ${createdClause.id}`,
      ).toEqual([{ body_html: "<p>Revised</p>" }]);
    });

    it("rejects expanded HTML over the limit for both create and update", async () => {
      become(a.owner, a.id);
      const savedTemplate = await rpc.createTemplate(template);
      const savedClause = await rpc.createClause(clause);
      const bodyHtml = "<p>" + "&".repeat(8_000) + "</p>";
      for (const call of [
        () => rpc.createTemplate({ ...template, bodyHtml }),
        () =>
          rpc.updateTemplate({ ...template, id: savedTemplate.id, bodyHtml }),
        () => rpc.createClause({ ...clause, bodyHtml }),
        () => rpc.updateClause({ ...clause, id: savedClause.id, bodyHtml }),
      ]) {
        await expect(call()).rejects.toMatchObject({
          code: "BAD_REQUEST",
          message: expect.stringMatching(/32,000 characters/),
        });
      }
      await expect(rpc.getTemplate(savedTemplate)).resolves.toMatchObject({
        bodyHtml: template.bodyHtml,
      });
      await expect(rpc.getClause(savedClause)).resolves.toMatchObject({
        bodyHtml: clause.bodyHtml,
      });
    });

    it("updates metadata and previews existing documents over the body limit", async () => {
      become(a.owner, a.id);
      const savedTemplate = await rpc.createTemplate(template);
      const savedClause = await rpc.createClause(clause);
      const bodyHtml =
        "<p>{{client.company}} " + "&amp;".repeat(8_000) + "</p>";
      await sql`UPDATE contract_templates SET body_html = ${bodyHtml} WHERE id = ${savedTemplate.id}`;
      await sql`UPDATE contract_clauses SET body_html = ${bodyHtml} WHERE id = ${savedClause.id}`;

      await rpc.updateTemplate({ ...savedTemplate, name: "Updated agreement" });
      await rpc.updateClause({
        ...savedClause,
        title: "Updated terms",
        category: "Updated fees",
      });
      await expect(rpc.getTemplate(savedTemplate)).resolves.toMatchObject({
        name: "Updated agreement",
        bodyHtml,
      });
      await expect(rpc.getClause(savedClause)).resolves.toMatchObject({
        title: "Updated terms",
        category: "Updated fees",
        bodyHtml,
      });
      await expect(
        rpc.preview({ templateId: savedTemplate.id, clientId: a.client }),
      ).resolves.toMatchObject({
        html: "<p>Org A " + "&amp;".repeat(8_000) + "</p>",
        warnings: [],
      });
    });

    it("writes a real unsigned draft with safely merged values and routes to its existing details", async () => {
      const company = "<img src=x onerror=bad()> & Company";
      const project = "<script>bad()</script>";
      const original = await rpcFixture(b.id, b.admin, {
        name: "Launch",
        bodyHtml:
          "<p>{{client.company}} / {{project.name}} / {{project.deadline}} / {{currency}} {{total}}</p>",
      });
      await sql`UPDATE clients SET company_name = ${company} WHERE id = ${b.client}`;
      await sql`UPDATE projects SET name = ${project} WHERE id = ${b.project}`;
      try {
        const selection = {
          templateId: original.id,
          clientId: b.client,
          projectId: b.project,
          totalCents: 123456,
          currency: "USD" as const,
        };
        const preview = await rpc.preview(selection);
        const draft = await rpc.createContractFromTemplate(selection);
        expect(draft.href).toBe(`/contracts/${draft.id}`);
        expect(preview.warnings).toEqual([]);
        const bodyPlainText = `${company} / ${project} / 2030-01-01 / USD 1,234.56`;
        expect(
          await sql`SELECT org_id, client_id, project_id, title, status, body_html, body_plain_text,
        signing_token, signing_token_expires_at, document_snapshot, signing_hash_version, signature_hash, signed_at, viewed_at, pdf_url
        FROM contracts WHERE id = ${draft.id}`,
        ).toEqual([
          {
            org_id: b.id,
            client_id: b.client,
            project_id: b.project,
            title: "Launch",
            status: "draft",
            body_html: preview.html,
            body_plain_text: bodyPlainText,
            signing_token: null,
            signing_token_expires_at: null,
            document_snapshot: null,
            signing_hash_version: null,
            signature_hash: null,
            signed_at: null,
            viewed_at: null,
            pdf_url: null,
          },
        ]);
        expect(preview.html).not.toMatch(/<(img|script)\b/);
      } finally {
        await sql`UPDATE clients SET company_name = ${b.name} WHERE id = ${b.client}`;
        await sql`UPDATE projects SET name = ${b.name} WHERE id = ${b.project}`;
      }
    });

    it("rejects foreign, revoked, archived and mismatched references without writing a draft", async () => {
      const record = await rpcFixture(b.id, b.owner, template);
      expect((await rpc.listClients({})).items.map(({ id }) => id)).not.toEqual(
        expect.arrayContaining([archivedClientId]),
      );
      expect((await rpc.listClients({})).items.map(({ id }) => id)).not.toEqual(
        expect.arrayContaining([revokedClientId]),
      );
      expect(
        (await rpc.listProjects({ clientId: b.client })).items.map(
          ({ id }) => id,
        ),
      ).toEqual([b.project]);
      const countDrafts = () =>
        sql`SELECT count(*) FROM contracts WHERE org_id = ${b.id} AND status = 'draft'`;
      const before = await countDrafts();
      for (const selection of [
        { clientId: a.client },
        { clientId: archivedClientId },
        { clientId: revokedClientId },
        { clientId: b.client, projectId: a.project },
        { clientId: b.client, projectId: secondaryProject },
      ]) {
        await expect(
          rpc.createContractFromTemplate({
            templateId: record.id,
            ...selection,
          }),
        ).rejects.toMatchObject({ code: "NOT_FOUND" });
      }
      expect(await countDrafts()).toEqual(before);
    });

    it("rejects a membership downgraded after draft preflight but before the insert transaction", async () => {
      const record = await rpcFixture(b.id, b.admin, template);
      const { withSystemRLS } = databaseClient;
      const enterInsertTransaction = vi
        .spyOn(databaseClient, "withSystemRLS")
        .mockImplementationOnce(async (callback) => {
          await sql`UPDATE org_memberships SET role = 'member' WHERE org_id = ${b.id} AND user_id = ${b.admin}`;
          return withSystemRLS(callback);
        });
      try {
        await expect(
          rpc.createContractFromTemplate({
            templateId: record.id,
            clientId: b.client,
          }),
        ).rejects.toMatchObject({ code: "FORBIDDEN" });
        expect(enterInsertTransaction).toHaveBeenCalledOnce();
      } finally {
        enterInsertTransaction.mockRestore();
        await sql`UPDATE org_memberships SET role = 'admin' WHERE org_id = ${b.id} AND user_id = ${b.admin}`;
      }
    });
  },
);

function rpcFixture(orgId: string, userId: string, data: typeof template) {
  become(userId, orgId);
  return rpc.createTemplate(data);
}
