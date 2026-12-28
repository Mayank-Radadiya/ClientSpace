import { readFileSync } from "node:fs";
import { become, integrations, resetRuntime } from "./runtime";
import "@/inngest/functions/ai/singleProjectHealthAnalysis";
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
import { appRouter } from "@/trpc/root";
import { NextRequest } from "next/server";
import * as workspaceHandoff from "@/app/switch-org/open/route";
import { getProjectActivity } from "@/features/projects/server/cache";
import {
  a,
  b,
  dualClient,
  dualMember,
  outsider,
  seedIsolationFixtures,
  secondaryProject,
  secondaryClient,
} from "./fixtures";
import {
  hasPostgres18,
  isolationPool as sql,
  installStorageLock,
  startIsolationDatabase,
  stopIsolationDatabase,
} from "./database";
import { brandingInput, contactInput, invoiceInput } from "./inputs";
import { testRouterReads } from "./router-reads";
import { testProjectRegressions } from "./project-regressions";
import { testRouterWrites } from "./router-writes";
import { testActionAndPdfIsolation } from "./actions-and-pdfs";
import {
  removeLogoAction,
  updateBrandingAction,
  uploadLogoAction,
} from "@/features/settings/server/brandingActions";

// The protected procedures must derive identity from the session, even when
// the caller was initialized with a different, privileged context.
const rpc = appRouter.createCaller({
  orgId: b.id,
  userId: b.owner,
  role: "owner",
  availableOrgs: [],
});
export type IsolationCaller = typeof rpc;

type HealthHandler = (args: {
  event: { data: { orgId: string; projectId: string } };
  step: { run: <T>(name: string, run: () => Promise<T>) => Promise<T> };
}) => Promise<unknown>;

const analyzeProject = integrations.registerJob.mock
  .calls[0]?.[2] as HealthHandler;

beforeEach(resetRuntime);
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const probes = {
  activity: () => rpc.activity.unreadCount(),
  analytics: () => rpc.analytics.getDashboardStats(),
  auth: () => rpc.auth.me(),
  billing: () => rpc.billing.getConnectStatus(),
  clientNotes: () => rpc.clientNotes.list({ clientId: a.client }),
  clients: () => rpc.clients.getClientById({ clientId: a.client }),
  comments: () => rpc.comments.byAssetId({ assetId: a.asset }),
  contacts: () => rpc.contacts.getAll(),
  contractTemplates: () => rpc.contractTemplates.listTemplates({}),
  contracts: () => rpc.contracts.list({}),
  csat: () => rpc.csat.getPulseSummary(),
  customDomain: () => rpc.customDomain.getDomainSettings(),
  dashboard: () => rpc.dashboard.getMetrics(),
  file: () => rpc.file.getAssetById({ assetId: a.asset }),
  files: () => rpc.files.versions({ assetId: a.asset }),
  invoice: () => rpc.invoice.getById({ id: a.invoice }),
  invoices: () => rpc.invoices.byId({ id: a.invoice }),
  milestones: () => rpc.milestones.list({ projectId: a.project }),
  messages: () => rpc.messages.listThreads({}),
  notifications: () => rpc.notifications.getSlackStatus(),
  organizations: () => rpc.organizations.getEmailDomainStatus(),
  portal: () => rpc.portal.orgBranding(),
  portalHub: () => rpc.portalHub.attention(),
  project: () => rpc.project.getById({ id: a.project }),
  projectNotes: () => rpc.projectNotes.get({ projectId: a.project }),
  projectTemplates: () => rpc.projectTemplates.list({}),
  projects: () => rpc.projects.byId({ id: a.project }),
  shareLinks: () =>
    rpc.shareLinks.listLinks({ entityType: "project", entityId: a.project }),
  timeTracking: () => rpc.timeTracking.listEntries({}),
  recurringInvoices: () => rpc.recurringInvoices.listSchedules({}),
  webhooks: () => rpc.webhooks.list({ workspaceOrgId: a.id }),
  statusDigests: () => rpc.statusDigests.listTeam({}),
};

it("keeps the router isolation inventory in step with the mounted root", () => {
  const mounted = new Set(
    Object.keys(appRouter._def.procedures).map((path) => path.split(".")[0]),
  );
  expect(new Set(Object.keys(probes))).toEqual(mounted);
});

it.each(Object.entries(probes))(
  "%s requires an active organization membership",
  async (_router, call) => {
    await expect(call()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    become(outsider, b.id);
    await expect(call()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  },
);

it.each(["", b.id])(
  "denies legacy Slack routes without a verified selected workspace (%s)",
  async (cookie) => {
    become(a.owner, cookie);
    for (const call of [
      () => rpc.notifications.getSlackStatus(),
      () =>
        rpc.notifications.updateSlackWebhook({
          expectedOrgId: a.id,
          webhookUrl: "https://hooks.slack.com/services/fixture",
        }),
      () =>
        rpc.notifications.updateSlackWebhook({
          expectedOrgId: a.id,
          webhookUrl: "",
        }),
      () => rpc.notifications.testSlackWebhook({ expectedOrgId: a.id }),
    ]) {
      await expect(call()).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
  },
);

it("fails closed on legacy Slack mutations when the webhook limiter is unavailable", async () => {
  become(a.owner, a.id);
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example.invalid");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", undefined);
  const workspace = { expectedOrgId: a.id };
  await expect(
    rpc.notifications.updateSlackWebhook({ ...workspace, webhookUrl: "" }),
  ).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  await expect(
    rpc.notifications.testSlackWebhook(workspace),
  ).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
});

it("rejects stale webhook workspace reads and writes after a cross-tab switch", async () => {
  become(b.owner, b.id);
  await expect(
    rpc.webhooks.slackStatus({ workspaceOrgId: a.id }),
  ).rejects.toMatchObject({ code: "CONFLICT" });
  await expect(
    rpc.webhooks.saveSlack({ expectedOrgId: a.id, url: "" }),
  ).rejects.toMatchObject({ code: "CONFLICT" });
  await expect(
    rpc.notifications.updateSlackWebhook({
      expectedOrgId: a.id,
      webhookUrl: "",
    }),
  ).rejects.toMatchObject({ code: "CONFLICT" });
});

it.each([
  ["client in A", a.clientUser, a.id],
  ["member in A", a.member, a.id],
  ["owner in A and client in B", dualClient, b.id],
  ["owner in A and member in B", dualMember, b.id],
])("rejects administrator mutations for a %s", async (_role, userId, orgId) => {
  become(userId, orgId);
  const privileged = [
    () => rpc.billing.createConnectLink(),
    () => rpc.billing.createPortalLink(),
    () => rpc.billing.getConnectStatus(),
    () => rpc.clientNotes.togglePin({ noteId: a.note }),
    () => rpc.clients.archiveClient({ clientId: a.client }),
    () => rpc.clients.unarchiveClient({ clientId: a.client }),
    () => rpc.clients.deleteClient({ clientId: a.client }),
    () => rpc.contracts.create({ clientId: a.client, title: "Fixture" }),
    () => rpc.contracts.update({ contractId: a.contract, title: "Fixture" }),
    () => rpc.contracts.sendToClient({ contractId: a.contract }),
    () => rpc.contracts.voidContract({ contractId: a.contract }),
    () => rpc.invoices.create(invoiceInput),
    () => rpc.invoices.update({ id: a.invoice, status: "paid" }),
    () => rpc.invoices.delete({ invoiceIds: [a.invoice] }),
    () => rpc.invoices.regeneratePdf({ id: a.invoice }),
    () => rpc.projects.archive({ projectId: a.project }),
    () => rpc.projects.delete({ id: a.project }),
    () =>
      rpc.projects.inviteMember({
        projectId: a.project,
        email: contactInput.email,
      }),
    () => rpc.customDomain.getDomainSettings(),
    () =>
      rpc.customDomain.addCustomDomain({ domain: "portal.example.invalid" }),
    () => rpc.customDomain.checkDomainStatus(),
    () => rpc.customDomain.removeCustomDomain(),
    () => rpc.organizations.addEmailDomain({ domain: "example.invalid" }),
    () => rpc.organizations.verifyEmailDomain({}),
    () => rpc.organizations.removeEmailDomain({}),
    () => rpc.organizations.updateBranding(brandingInput),
    () => rpc.organizations.updateBusiness({ name: "Fixture" }),
  ];
  for (const call of privileged) {
    await expect(call()).rejects.toMatchObject({ code: "FORBIDDEN" });
  }
  await expect(rpc.notifications.getSlackStatus()).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  await expect(
    rpc.notifications.updateSlackWebhook({
      expectedOrgId: a.id,
      webhookUrl: "https://hooks.slack.com/services/fixture",
    }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(
    rpc.notifications.updateSlackWebhook({
      expectedOrgId: a.id,
      webhookUrl: "",
    }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(
    rpc.notifications.testSlackWebhook({ expectedOrgId: a.id }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(updateBrandingAction(new FormData())).resolves.toEqual({
    success: false,
    error: "Unauthorized",
  });
  await expect(uploadLogoAction(new FormData())).resolves.toEqual({
    success: false,
    error: "Unauthorized",
  });
  await expect(removeLogoAction("logo")).resolves.toEqual({
    success: false,
    error: "Unauthorized",
  });
  expect(integrations.fetch).not.toHaveBeenCalled();
  expect(integrations.upload).not.toHaveBeenCalled();
});

it.each([a.clientUser, dualClient])(
  "blocks client actions in team-only routers",
  async (user) => {
    become(user, user === dualClient ? b.id : a.id);
    const teamOnly = [
      () => rpc.comments.resolveAnnotation({ commentId: a.comment }),
      () => rpc.contacts.getAll(),
      () => rpc.contacts.create(contactInput),
      () => rpc.contacts.update({ id: a.contact, ...contactInput }),
      () => rpc.contacts.delete({ id: a.contact }),
      () => rpc.files.delete({ assetId: a.asset, projectId: a.project }),
      () =>
        rpc.milestones.create({
          projectId: a.project,
          title: "Fixture",
          order: 0,
        }),
      () => rpc.projectNotes.get({ projectId: a.project }),
      () =>
        rpc.projectNotes.upsert({ projectId: a.project, content: "Fixture" }),
    ];
    for (const call of teamOnly) {
      await expect(call()).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
  },
);

describe.runIf(hasPostgres18)(
  "two-organization isolation on PostgreSQL 18",
  () => {
    beforeAll(async () => {
      await startIsolationDatabase();
      await installStorageLock();
      await seedIsolationFixtures();
      const connection = await sql.reserve();
      try {
        for (const migration of [
          "phase13-p4-features-rls.sql",
          "phase14-security-polish-rls.sql",
        ]) {
          await connection.unsafe(
            readFileSync(
              new URL(
                `../../supabase/migrations/${migration}`,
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
      integrations.useDatabaseMemberships = true;
    }, 30_000);
    afterAll(stopIsolationDatabase);

    it("rejects cross-organization health analysis at dispatch and in the worker", async () => {
      become(dualMember, a.id);
      await expect(
        rpc.projects.triggerHealthAnalysis({ projectId: b.project }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
      expect(integrations.send).not.toHaveBeenCalled();
      await expect(
        rpc.projects.triggerHealthAnalysis({ projectId: a.project }),
      ).resolves.toEqual({ dispatched: true });
      expect(integrations.send).toHaveBeenCalledExactlyOnceWith({
        name: "project/health.requested",
        data: { orgId: a.id, projectId: a.project },
      });

      await expect(
        analyzeProject({
          event: { data: { orgId: a.id, projectId: b.project } },
          step: { run: (_name, run) => run() },
        }),
      ).rejects.toThrow("not found");
      expect(integrations.fetch).not.toHaveBeenCalled();
      expect(
        await sql`SELECT id FROM project_health WHERE org_id = ${a.id} AND project_id = ${b.project}`,
      ).toEqual([]);
    });

    it("lets an admin change only the portal domain of their active organization", async () => {
      become(a.admin, b.id);
      vi.stubEnv("VERCEL_API_TOKEN", "vercel_fixture");
      vi.stubEnv("VERCEL_PROJECT_ID", "project_fixture");
      vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example.invalid");
      vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "redis_fixture");
      const domain = "portal-a.example.invalid";
      integrations.fetch.mockImplementation(async (_url, init) => {
        if (init?.method === "POST")
          return Response.json({ name: domain }, { status: 201 });
        if (init?.method === "GET")
          return Response.json({ name: domain, verified: true });
        if (init?.method === "DELETE")
          return new Response(null, { status: 204 });
        throw new Error("Unexpected hosting-provider request");
      });
      await sql`UPDATE organizations SET plan = 'pro' WHERE id = ${a.id}`;

      try {
        await expect(
          rpc.customDomain.addCustomDomain({ domain }),
        ).resolves.toMatchObject({ domain });
        await expect(
          rpc.customDomain.checkDomainStatus(),
        ).resolves.toMatchObject({ status: "active" });
        await expect(
          rpc.customDomain.getDomainSettings(),
        ).resolves.toMatchObject({
          customDomain: domain,
          customDomainVerified: true,
        });

        expect(
          await sql`SELECT custom_domain, custom_email_domain FROM organizations WHERE id = ${a.id}`,
        ).toEqual([{ custom_domain: domain, custom_email_domain: null }]);
        expect(
          await sql`SELECT custom_domain, custom_email_domain FROM organizations WHERE id = ${b.id}`,
        ).toEqual([
          { custom_domain: null, custom_email_domain: "org-b.example.invalid" },
        ]);

        await expect(rpc.customDomain.removeCustomDomain()).resolves.toEqual({
          success: true,
        });
        await expect(
          rpc.customDomain.getDomainSettings(),
        ).resolves.toMatchObject({
          customDomain: null,
          customDomainVerified: false,
        });
        expect(integrations.fetch).toHaveBeenCalledTimes(3);
        for (const [url] of integrations.fetch.mock.calls) {
          expect(url).toMatch(
            /^https:\/\/api\.vercel\.com\/v(?:9|10)\/projects\/project_fixture\/domains/,
          );
        }
      } finally {
        await sql`UPDATE organizations SET plan = 'starter' WHERE id = ${a.id}`;
      }
    });

    it("returns stored client notification links relative to the portal host", async () => {
      const [row] = await sql<{ id: string }[]>`
        INSERT INTO notifications (user_id, org_id, title, type, link)
        VALUES (${a.clientUser}, ${a.id}, 'Your invoice', 'invoice.paid',
          ${`https://clientspace.qzz.io/invoices/${a.invoice}`})
        RETURNING id
      `;
      const id = row!.id;

      try {
        become(a.clientUser, a.id);
        const { notifications } = await rpc.activity.getNotifications({});
        expect(notifications).toContainEqual(
          expect.objectContaining({
            id,
            link: `/portal/invoices/${a.invoice}`,
          }),
        );
      } finally {
        await sql`DELETE FROM notifications WHERE id = ${id}`;
      }
    });

    it("rejects a workspace confirmation when a revoked client retains their membership", async () => {
      vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.example.test");
      become(a.clientUser, a.id);
      await sql`UPDATE clients SET status = 'revoked' WHERE id = ${a.client}`;
      try {
        expect(
          await sql`SELECT role FROM org_memberships WHERE org_id = ${a.id} AND user_id = ${a.clientUser}`,
        ).toEqual([{ role: "client" }]);
        const query = new URLSearchParams({ orgId: a.id, next: "/portal" });
        const response = await workspaceHandoff.POST(
          new NextRequest(`https://app.example.test/switch-org/open?${query}`, {
            method: "POST",
            headers: {
              host: "app.example.test",
              origin: "https://app.example.test",
            },
          }),
        );
        expect(response.status).toBe(404);
        expect(response.headers.get("set-cookie")).toBeNull();
      } finally {
        await sql`UPDATE clients SET status = 'active' WHERE id = ${a.client}`;
      }
    });

    it.each(["GET", "HEAD", "POST"] as const)(
      "rejects an archived client with active login status on workspace %s",
      async (method) => {
        const origin = "https://app.example.test";
        vi.stubEnv("NEXT_PUBLIC_APP_URL", origin);
        become(a.clientUser, a.id);
        await sql`UPDATE clients SET lifecycle_status = 'archived' WHERE id = ${a.client}`;
        await sql`UPDATE organizations SET custom_domain = 'test.portal.example', custom_domain_verified = true,
          custom_domain_status = 'active' WHERE id = ${a.id}`;
        try {
          expect(
            await sql`SELECT status, lifecycle_status FROM clients WHERE id = ${a.client}`,
          ).toEqual([{ status: "active", lifecycle_status: "archived" }]);
          const query = new URLSearchParams({
            orgId: a.id,
            next: "/portal/messages",
          });
          const response = await workspaceHandoff[method](
            new NextRequest(`${origin}/switch-org/open?${query}`, {
              method,
              headers: { host: "app.example.test", origin },
            }),
          );
          expect(response.status).toBe(404);
          expect(response.headers.get("set-cookie")).toBeNull();
          expect(response.headers.get("location")).toBeNull();
        } finally {
          await sql`UPDATE clients SET lifecycle_status = 'active' WHERE id = ${a.client}`;
          await sql`UPDATE organizations SET custom_domain = NULL, custom_domain_verified = false,
            custom_domain_status = 'none' WHERE id = ${a.id}`;
        }
      },
    );

    it("keeps private activity out of the feeds of two clients in the same organization", async () => {
      const signed = "10000000-0000-4000-8000-000000000701";
      const draft = "10000000-0000-4000-8000-000000000702";
      await sql`INSERT INTO activity_logs (id, org_id, project_id, actor_id, event_type, metadata)
        VALUES (${signed}, ${b.id}, NULL, ${b.owner}, 'contract_signed',
          '{"event":"contract.signed","contractTitle":"Confidential","clientName":"Private signer"}'),
          (${draft}, ${b.id}, ${b.project}, ${b.owner}, 'invoice_created',
          '{"event":"invoice.created","invoiceNumber":9999}')`;
      try {
        become(b.owner, b.id);
        const { logs } = await rpc.activity.getActivityLogs({});
        expect(logs.map(({ id }) => id)).toEqual(
          expect.arrayContaining([signed, draft]),
        );

        for (const [user, projectId, clientId] of [
          [b.clientUser, b.project, b.client],
          [dualClient, secondaryProject, secondaryClient],
        ] as const) {
          become(user, b.id);
          await expect(rpc.activity.getActivityLogs({})).rejects.toMatchObject({
            code: "FORBIDDEN",
          });
          await expect(
            rpc.dashboard.getRecentActivity({}),
          ).rejects.toMatchObject({ code: "FORBIDDEN" });
          await expect(
            rpc.clients.getClientActivity({ clientId }),
          ).rejects.toMatchObject({ code: "FORBIDDEN" });
          await expect(
            getProjectActivity({ userId: user, orgId: b.id }, projectId),
          ).resolves.toEqual([]);
          const portalActivity = await rpc.portal.recentActivity();
          expect(portalActivity).toEqual(
            user === b.clientUser
              ? [
                  {
                    id: b.activity,
                    eventType: "project_created",
                    createdAt: expect.anything(),
                  },
                ]
              : [],
          );
          const visible = [
            ...portalActivity,
            ...(await rpc.activity.dashboard({})),
            ...(await rpc.activity.byProject({ projectId })).items,
          ];
          expect(visible.map(({ id }) => id)).not.toContain(signed);
          expect(visible.map(({ id }) => id)).not.toContain(draft);
        }
      } finally {
        await sql`DELETE FROM activity_logs WHERE id IN (${signed}, ${draft})`;
      }
    });

    it("keeps resolved proofs and replies visible when their author's profile is hidden", async () => {
      const rootId = "10000000-0000-4000-8000-000000000711";
      const replyId = "10000000-0000-4000-8000-000000000712";
      const deletedId = "10000000-0000-4000-8000-000000000713";
      await sql`INSERT INTO comments (id, org_id, project_id, asset_id, author_id, parent_id, body, resolved, deleted_at)
        VALUES
          (${rootId}, ${a.id}, ${a.project}, ${a.asset}, ${outsider}, NULL, 'Resolved proof', true, NULL),
          (${replyId}, ${a.id}, ${a.project}, ${a.asset}, ${outsider}, ${rootId}, 'Reply', false, NULL),
          (${deletedId}, ${a.id}, ${a.project}, ${a.asset}, ${a.owner}, NULL, 'Deleted proof', false, now())`;
      try {
        become(a.clientUser, a.id);
        const [asset] = await rpc.portal.projectAssets({
          projectId: a.project,
        });
        expect(asset?.openAnnotationsCount).toBe(1);
        const annotations = await rpc.comments.getAnnotationsForAsset({
          assetId: a.asset,
        });
        expect(asset?.initialAnnotations).toEqual(annotations);
        expect(annotations.some(({ id }) => id === deletedId)).toBe(false);
        expect(annotations.find(({ id }) => id === rootId)).toMatchObject({
          resolved: true,
          author: { id: outsider, name: "Unknown author", email: "" },
          replies: [
            {
              id: replyId,
              author: { id: outsider, name: "Unknown author", email: "" },
            },
          ],
        });
      } finally {
        await sql`DELETE FROM comments WHERE id IN (${replyId}, ${rootId}, ${deletedId})`;
      }
    });

    testRouterReads(rpc);
    testProjectRegressions(rpc);
    testRouterWrites(rpc);
    testActionAndPdfIsolation();
  },
);
