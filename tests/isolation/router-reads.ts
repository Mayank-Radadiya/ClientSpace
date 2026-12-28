import { getInvoiceList } from "@/features/invoices/server/queries";
import { expect, it } from "vitest";
import {
  a,
  b,
  dualClient,
  dualMember,
  foreignInvoice,
  secondaryClient,
  secondaryProject,
  storagePath,
} from "./fixtures";
import { isolationPool as sql } from "./database";
import { become, integrations } from "./runtime";
import type { IsolationCaller } from "./two-organizations.test";

export function testRouterReads(rpc: IsolationCaller) {
  it("scopes session, dashboard, activity and analytics to the selected membership", async () => {
    become(dualMember, a.id);
    await expect(rpc.auth.me()).resolves.toMatchObject({ id: dualMember });
    await expect(rpc.analytics.getDashboardStats()).resolves.toMatchObject({
      outstandingByCurrency: [{ currency: "USD", amountCents: 1200 }],
      activeProjects: 1,
    });
    await expect(rpc.analytics.getRevenueChart()).resolves.toEqual([]);
    const projects = await rpc.dashboard.getRecentProjects();
    expect(projects).toEqual([expect.objectContaining({ id: a.project })]);
    expect(JSON.stringify(await rpc.dashboard.getMetrics())).not.toContain(
      b.name,
    );
    expect(
      JSON.stringify(await rpc.dashboard.getRecentActivity({})),
    ).not.toContain(b.activity);
    expect((await rpc.activity.getActivityLogs({})).logs).toEqual([
      expect.objectContaining({ id: a.activity }),
    ]);
    await expect(
      rpc.activity.byProject({ projectId: b.project }),
    ).resolves.toMatchObject({ items: [] });

    become(dualMember, b.id);
    await expect(rpc.analytics.getDashboardStats()).resolves.toMatchObject({
      outstandingByCurrency: [{ currency: "USD", amountCents: 4400 }],
      activeProjects: 1,
    });
    expect((await rpc.activity.getActivityLogs({})).logs).toEqual([
      expect.objectContaining({ id: b.activity }),
    ]);
  });

  it("paginates tied activity and preserves sub-millisecond ordering", async () => {
    const ids = [
      "9f1ab394-8221-48ba-a428-2c1173420001",
      "9f1ab394-8221-48ba-a428-2c1173420002",
      "9f1ab394-8221-48ba-a428-2c1173420003",
    ];
    const at = "2099-01-01T12:00:00.123456Z";
    await sql`INSERT INTO activity_logs (id, org_id, project_id, actor_id, event_type, metadata, created_at)
      VALUES (${ids[0]!}, ${a.id}, ${a.project}, ${a.owner}, 'project_created', '{}', '2099-01-01T12:00:00.123455Z'),
             (${ids[1]!}, ${a.id}, ${a.project}, ${a.owner}, 'project_created', '{}', ${at}),
             (${ids[2]!}, ${a.id}, ${a.project}, ${a.owner}, 'project_created', '{}', ${at})`;
    try {
      become(a.owner, a.id);
      const first = await rpc.activity.byProject({
        projectId: a.project,
        limit: 1,
      });
      expect(first.items.map(({ id }) => id)).toEqual([ids[2]]);
      expect(first.nextCursor).toEqual({ at, id: ids[2] });
      const second = await rpc.activity.byProject({
        projectId: a.project,
        limit: 2,
        cursor: first.nextCursor,
      });
      expect(second.items.map(({ id }) => id)).toEqual([ids[1], ids[0]]);
    } finally {
      await sql`DELETE FROM activity_logs WHERE id IN ${sql(ids)}`;
    }
  });

  it("keeps cached project, file, activity and analytics results separate by user", async () => {
    become(b.owner, b.id);
    await sql`UPDATE invoices SET status = 'paid', paid_at = now() WHERE id = ${b.invoice}`;
    try {
      await expect(rpc.projects.list({})).resolves.toMatchObject({
        items: expect.arrayContaining([
          expect.objectContaining({ id: b.project }),
          expect.objectContaining({ id: secondaryProject }),
        ]),
      });
      await expect(getInvoiceList(b.id, b.owner)).resolves.toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id: b.invoice }),
          expect.objectContaining({ id: foreignInvoice }),
        ]),
      );
      await expect(
        rpc.invoices.list({ clientId: secondaryClient }),
      ).resolves.toMatchObject({
        items: [expect.objectContaining({ id: foreignInvoice })],
      });
      await expect(rpc.invoices.byId({ id: b.invoice })).resolves.toMatchObject(
        { id: b.invoice },
      );
      await expect(rpc.analytics.getRevenueChart()).resolves.toMatchObject([
        { amountCents: 3500 },
      ]);

      become(dualClient, b.id);
      await expect(rpc.projects.list({})).resolves.toMatchObject({
        items: [expect.objectContaining({ id: secondaryProject })],
      });
      await expect(getInvoiceList(b.id, dualClient)).resolves.toEqual([
        expect.objectContaining({ id: foreignInvoice }),
      ]);
      await expect(rpc.invoices.list({})).resolves.toMatchObject({
        items: [expect.objectContaining({ id: foreignInvoice })],
      });
      await expect(rpc.invoices.byId({ id: b.invoice })).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
      await expect(rpc.analytics.getRevenueChart()).resolves.toEqual([]);
    } finally {
      await sql`UPDATE invoices SET status = 'sent', paid_at = NULL WHERE id = ${b.invoice}`;
    }

    become(b.owner, b.id);
    await expect(
      rpc.projects.byId({ id: secondaryProject }),
    ).resolves.toMatchObject({ id: secondaryProject });
    await expect(
      rpc.files.list({ projectId: b.project }),
    ).resolves.toMatchObject({
      items: [expect.objectContaining({ id: b.asset })],
    });
    await expect(
      rpc.files.versions({ assetId: b.asset }),
    ).resolves.toHaveLength(1);
    await expect(rpc.analytics.getDashboardStats()).resolves.toMatchObject({
      activeProjects: 2,
    });
    await expect(
      rpc.activity.byProject({ projectId: b.project }),
    ).resolves.toMatchObject({
      items: [expect.objectContaining({ id: b.activity })],
    });
    await expect(
      rpc.invoices.getProjectFinancials({ projectId: b.project }),
    ).resolves.toMatchObject({ totalBilled: 3500 });

    become(b.member, b.id);
    await expect(
      rpc.project.getById({ id: secondaryProject }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(rpc.projects.list({})).resolves.toMatchObject({
      items: [expect.objectContaining({ id: b.project })],
    });
    await expect(rpc.analytics.getDashboardStats()).resolves.toMatchObject({
      activeProjects: 1,
    });

    become(dualClient, b.id);
    await expect(rpc.file.getAssets({ projectId: b.project })).resolves.toEqual(
      [],
    );
    await expect(
      rpc.file.getVersionHistory({ assetId: b.asset }),
    ).resolves.toEqual([]);
    await expect(
      rpc.activity.byProject({ projectId: b.project }),
    ).resolves.toMatchObject({ items: [] });
    await expect(
      rpc.invoice.getProjectFinancials({ projectId: b.project }),
    ).resolves.toMatchObject({ totalBilled: 0 });
  });

  it("reads live invoice detail under each requesting user's access scope", async () => {
    try {
      for (const userId of [b.owner, b.clientUser]) {
        become(userId, b.id);
        const read = () => rpc.invoices.byId({ id: b.invoice });
        await sql`UPDATE invoices SET pdf_status='pending' WHERE id=${b.invoice}`;
        await expect(read()).resolves.toMatchObject({
          id: b.invoice,
          pdfStatus: "pending",
        });
        await sql`UPDATE invoices SET pdf_status='ready' WHERE id=${b.invoice}`;
        await expect(read()).resolves.toMatchObject({
          id: b.invoice,
          pdfStatus: "ready",
        });
        await expect(
          rpc.invoices.byId({ id: a.invoice }),
        ).rejects.toMatchObject({ code: "NOT_FOUND" });
      }
    } finally {
      await sql`UPDATE invoices SET pdf_status='ready' WHERE id=${b.invoice}`;
    }
  });

  it("keeps warm raw activity team-only and rechecks client analytics", async () => {
    await sql`UPDATE invoices SET status = 'paid', paid_at = now() WHERE id = ${a.invoice}`;
    try {
      become(a.owner, a.id);
      await expect(
        rpc.activity.byProject({ projectId: a.project }),
      ).resolves.toMatchObject({
        items: [expect.objectContaining({ id: a.activity })],
      });
      await expect(rpc.activity.dashboard({})).resolves.toEqual([
        expect.objectContaining({ id: a.activity }),
      ]);

      become(a.clientUser, a.id);
      await expect(rpc.activity.getActivityLogs({})).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      await expect(
        rpc.activity.byProject({ projectId: a.project }),
      ).resolves.toMatchObject({ items: [] });
      await expect(rpc.activity.dashboard({})).resolves.toEqual([]);
      await expect(rpc.analytics.getDashboardStats()).resolves.toMatchObject({
        activeProjects: 1,
        revenueByCurrency: [{ currency: "USD", amountCents: 1200 }],
      });
      await expect(rpc.analytics.getRevenueChart()).resolves.toMatchObject([
        { amountCents: 1200 },
      ]);

      become(a.owner, a.id);
      await rpc.clients.archiveClient({ clientId: a.client });
      become(a.clientUser, a.id);

      await expect(rpc.activity.getActivityLogs({})).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      await expect(
        rpc.activity.byProject({ projectId: a.project }),
      ).resolves.toMatchObject({ items: [] });
      await expect(rpc.activity.dashboard({})).resolves.toEqual([]);
      await expect(rpc.analytics.getDashboardStats()).resolves.toEqual({
        activeClients: 0,
        activeProjects: 0,
        outstandingByCurrency: [],
        revenueByCurrency: [],
      });
      await expect(rpc.analytics.getRevenueChart()).resolves.toEqual([]);
    } finally {
      await sql`UPDATE clients SET status = 'active' WHERE id = ${a.client}`;
      await sql`UPDATE invoices SET status = 'sent', paid_at = NULL WHERE id = ${a.invoice}`;
    }
  });

  it("checks warm project lists against current visibility after client reassignment", async () => {
    become(b.clientUser, b.id);
    await expect(rpc.projects.list({})).resolves.toMatchObject({
      items: [expect.objectContaining({ id: b.project })],
    });
    await expect(rpc.analytics.getDashboardStats()).resolves.toMatchObject({
      activeProjects: 1,
    });
    become(dualClient, b.id);
    await expect(rpc.projects.list({})).resolves.toMatchObject({
      items: [expect.objectContaining({ id: secondaryProject })],
    });
    await expect(rpc.analytics.getDashboardStats()).resolves.toMatchObject({
      activeProjects: 1,
    });

    become(b.owner, b.id);
    try {
      await expect(
        rpc.projects.update({
          id: b.project,
          data: { clientId: secondaryClient },
        }),
      ).resolves.toMatchObject({ id: b.project, clientId: secondaryClient });
      expect(integrations.revokeCache).toHaveBeenCalledWith(
        `org-${b.id}-projects`,
        { expire: 0 },
      );

      // The test deliberately keeps cached entries after invalidation.
      become(b.clientUser, b.id);
      await expect(rpc.projects.list({})).resolves.toMatchObject({ items: [] });
      await expect(rpc.analytics.getDashboardStats()).resolves.toMatchObject({
        activeProjects: 0,
      });
      become(dualClient, b.id);
      const { items } = await rpc.projects.list({});
      expect(items.map(({ id }) => id).sort()).toEqual(
        [b.project, secondaryProject].sort(),
      );
      await expect(rpc.analytics.getDashboardStats()).resolves.toMatchObject({
        activeProjects: 2,
      });
    } finally {
      await sql`UPDATE projects SET client_id = ${b.client} WHERE id = ${b.project}`;
    }
  });

  it("drops invoices for an archived client record when the user retains another active client record", async () => {
    const [unassigned] = await sql<{ id: string }[]>`
      INSERT INTO clients (org_id, user_id, email, company_name)
      VALUES (${a.id}, ${a.clientUser}, 'unassigned@example.invalid', 'Client without projects')
      RETURNING id
    `;
    const clientId = unassigned!.id;

    try {
      await sql`UPDATE invoices SET status = 'paid', paid_at = now() WHERE id = ${a.invoice}`;
      await sql`INSERT INTO invoices (org_id, client_id, number, status, amount_cents, paid_at)
        VALUES (${a.id}, ${clientId}, 901, 'paid', 1700, now()),
               (${a.id}, ${clientId}, 902, 'sent', 800, NULL)`;

      become(a.clientUser, a.id);
      await expect(rpc.analytics.getDashboardStats()).resolves.toMatchObject({
        activeProjects: 1,
        activeClients: 2,
        revenueByCurrency: [{ currency: "USD", amountCents: 2900 }],
        outstandingByCurrency: [{ currency: "USD", amountCents: 800 }],
      });
      await expect(rpc.analytics.getRevenueChart()).resolves.toMatchObject([
        { amountCents: 2900 },
      ]);

      become(a.owner, a.id);
      await rpc.clients.archiveClient({ clientId });
      become(a.clientUser, a.id);
      await expect(rpc.analytics.getDashboardStats()).resolves.toMatchObject({
        activeProjects: 1,
        activeClients: 1,
        revenueByCurrency: [{ currency: "USD", amountCents: 1200 }],
        outstandingByCurrency: [],
      });
      await expect(rpc.analytics.getRevenueChart()).resolves.toMatchObject([
        { amountCents: 1200 },
      ]);
    } finally {
      await sql`DELETE FROM invoices WHERE client_id = ${clientId}`;
      await sql`DELETE FROM clients WHERE id = ${clientId}`;
      await sql`UPDATE invoices SET status = 'sent', paid_at = NULL WHERE id = ${a.invoice}`;
    }
  });

  it("updates owner and admin project counts after project creation, archiving and deletion", async () => {
    const expectActiveProjects = async (activeProjects: number) => {
      for (const userId of [a.owner, a.admin]) {
        become(userId, a.id);
        await expect(rpc.analytics.getDashboardStats()).resolves.toMatchObject({
          activeProjects,
        });
      }
    };
    await expectActiveProjects(1);
    const [project] = await sql<{ id: string; status: string }[]>`
      INSERT INTO projects (org_id, client_id, name, description, deadline)
      VALUES (${a.id}, ${a.client}, 'Extra project', 'Analytics count fixture', '2030-01-01')
      RETURNING id, status
    `;
    const { id, status } = project!;

    try {
      await expectActiveProjects(2);
      await sql`UPDATE projects SET status = 'archived' WHERE id = ${id}`;
      await expectActiveProjects(1);
      await sql`UPDATE projects SET status = ${status} WHERE id = ${id}`;
      await expectActiveProjects(2);
      await sql`DELETE FROM projects WHERE id = ${id}`;
      await expectActiveProjects(1);
    } finally {
      await sql`DELETE FROM projects WHERE id = ${id}`;
    }
  });

  it("updates warm dashboard totals when a member loses a project assignment", async () => {
    become(a.member, a.id);
    await expect(rpc.analytics.getDashboardStats()).resolves.toMatchObject({
      activeProjects: 1,
    });

    await sql`DELETE FROM project_members WHERE project_id = ${a.project} AND user_id = ${a.member}`;
    try {
      await expect(rpc.analytics.getDashboardStats()).resolves.toMatchObject({
        activeProjects: 0,
      });
    } finally {
      await sql`INSERT INTO project_members (project_id, user_id) VALUES (${a.project}, ${a.member})`;
    }
  });

  it.each(["archiveClient", "updateLifecycle"] as const)(
    "immediately denies a revoked client with warm project and file caches (%s)",
    async (method) => {
      const file = { assetId: a.asset };
      const project = { projectId: a.project };

      become(a.clientUser, a.id);
      await expect(rpc.projects.byId({ id: a.project })).resolves.toMatchObject(
        { id: a.project },
      );
      await expect(rpc.projects.list({})).resolves.toMatchObject({
        items: [expect.objectContaining({ id: a.project })],
      });
      await expect(rpc.files.list(project)).resolves.toMatchObject({
        items: [expect.objectContaining({ id: a.asset })],
      });
      await expect(rpc.files.versions(file)).resolves.toHaveLength(1);

      await expect(rpc.invoices.byId({ id: a.invoice })).resolves.toMatchObject(
        { id: a.invoice },
      );
      await expect(rpc.invoices.list({})).resolves.toMatchObject({
        items: [expect.objectContaining({ id: a.invoice })],
      });

      become(a.owner, a.id);
      try {
        if (method === "archiveClient")
          await rpc.clients.archiveClient({ clientId: a.client });
        else
          await rpc.clients.updateLifecycle({
            clientId: a.client,
            lifecycleStatus: "archived",
          });
        expect(integrations.revokeCache).toHaveBeenCalledWith(
          `org-${a.id}-client-access`,
          { expire: 0 },
        );

        // Keep the cache entries warm to exercise the read-time access check even
        // if invalidation has not propagated to the server handling this request.
        become(a.clientUser, a.id);
        await expect(
          rpc.projects.byId({ id: a.project }),
        ).rejects.toMatchObject({ code: "NOT_FOUND" });
        await expect(rpc.projects.list({})).resolves.toMatchObject({
          items: [],
        });
        await expect(rpc.files.list(project)).resolves.toMatchObject({
          items: [],
        });
        await expect(rpc.files.versions(file)).resolves.toEqual([]);
        await expect(
          rpc.invoices.byId({ id: a.invoice }),
        ).rejects.toMatchObject({ code: "NOT_FOUND" });
        await expect(rpc.invoices.list({})).resolves.toMatchObject({
          items: [],
        });
      } finally {
        await sql`UPDATE clients SET status = 'active', lifecycle_status = 'active' WHERE id = ${a.client}`;
      }
    },
  );

  it("denies Org B records from both canonical routers and compatibility aliases", async () => {
    become(dualMember, a.id);
    await expect(rpc.projects.byId({ id: b.project })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(rpc.project.getById({ id: b.project })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(rpc.files.versions({ assetId: b.asset })).resolves.toEqual([]);
    await expect(
      rpc.files.getFolders({ projectId: b.project }),
    ).resolves.toEqual([]);
    await expect(
      rpc.file.getFolders({ projectId: b.project }),
    ).resolves.toEqual([]);
    await expect(
      rpc.file.getAssetById({ assetId: b.asset }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      rpc.files.getSignedDownloadUrl({ storagePath: storagePath(b) }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      rpc.file.getSignedDownloadUrl({ storagePath: storagePath(b) }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(rpc.invoices.byId({ id: b.invoice })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(rpc.invoice.getById({ id: b.invoice })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(
      rpc.invoice.getByProject({ projectId: b.project }),
    ).resolves.toEqual([]);
    await expect(rpc.invoice.getAll({})).resolves.toEqual([
      expect.objectContaining({ id: a.invoice }),
    ]);
    expect(integrations.signDownload).not.toHaveBeenCalled();
  });

  it("returns a colleague's client note with a fallback when RLS hides their profile", async () => {
    become(a.member, a.id);
    await expect(
      rpc.clientNotes.list({ clientId: a.client }),
    ).resolves.toMatchObject({
      items: [
        {
          id: a.note,
          authorId: dualMember,
          authorName: "Team member",
          authorAvatarUrl: null,
        },
      ],
    });
  });

  it("returns only the active organization's notes, contacts, comments and milestones", async () => {
    become(dualMember, a.id);
    await expect(
      rpc.clientNotes.list({ clientId: a.client }),
    ).resolves.toMatchObject({
      items: [expect.objectContaining({ id: a.note })],
    });
    await expect(
      rpc.clientNotes.list({ clientId: b.client }),
    ).resolves.toMatchObject({ items: [] });
    await expect(rpc.contacts.getAll()).resolves.toEqual([
      expect.objectContaining({ id: a.contact }),
    ]);
    await expect(rpc.comments.byAssetId({ assetId: a.asset })).resolves.toEqual(
      [expect.objectContaining({ id: a.comment })],
    );
    await expect(rpc.comments.byAssetId({ assetId: b.asset })).resolves.toEqual(
      [],
    );
    await expect(
      rpc.comments.getAnnotationsForAsset({ assetId: b.asset }),
    ).resolves.toEqual([]);
    await expect(
      rpc.milestones.list({ projectId: a.project }),
    ).resolves.toEqual([expect.objectContaining({ id: a.milestone })]);
    await expect(
      rpc.milestones.list({ projectId: b.project }),
    ).resolves.toEqual([]);
    await expect(
      rpc.projectNotes.get({ projectId: a.project }),
    ).resolves.toMatchObject({ content: a.name });
    await expect(
      rpc.projectNotes.get({ projectId: b.project }),
    ).resolves.toMatchObject({ content: "" });
  });

  it("scopes client records, contracts, billing and organization settings", async () => {
    become(dualMember, a.id);
    await expect(
      rpc.clients.getClientProjects({ clientId: b.client }),
    ).resolves.toEqual([]);
    await expect(
      rpc.clients.getClientInvoices({ clientId: b.client }),
    ).resolves.toEqual([]);
    await expect(
      rpc.clients.getClientActivity({ clientId: b.client }),
    ).resolves.toEqual([]);
    await expect(
      rpc.clients.getClientById({ clientId: b.client }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(rpc.contracts.list({})).resolves.toEqual([
      expect.objectContaining({ id: a.contract }),
    ]);
    await expect(
      rpc.contracts.getById({ contractId: b.contract }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(rpc.billing.getConnectStatus()).resolves.toMatchObject({
      connected: false,
    });
    await expect(rpc.organizations.getEmailDomainStatus()).resolves.toEqual({
      configured: false,
    });
    become(a.owner, a.id);
    await expect(rpc.notifications.getSlackStatus()).resolves.toEqual({
      connected: false,
    });

    become(b.owner, b.id);
    await expect(rpc.notifications.getSlackStatus()).resolves.toEqual({
      connected: true,
    });
    become(b.member, b.id);
    await expect(
      rpc.organizations.getEmailDomainStatus(),
    ).resolves.toMatchObject({
      configured: true,
      domain: "org-b.example.invalid",
    });
  });

  it("only exposes the active portal client's own projects and invoices", async () => {
    become(a.clientUser, a.id);
    await expect(rpc.portal.orgBranding()).resolves.toMatchObject({
      name: a.name,
    });
    await expect(rpc.portal.activeProjects()).resolves.toEqual([
      expect.objectContaining({ id: a.project }),
    ]);
    await expect(rpc.portal.openInvoices()).resolves.toEqual([
      expect.objectContaining({ id: a.invoice }),
    ]);
    await expect(
      rpc.portal.projectById({ projectId: b.project }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      rpc.portal.projectAssets({ projectId: b.project }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      rpc.portal.bulkApproveForProject({ projectId: b.project }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      rpc.portal.createPaymentIntent({ invoiceId: b.invoice }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    become(dualClient, a.id);
    await expect(rpc.portal.activeProjects()).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    become(dualClient, b.id);
    await expect(rpc.portal.activeProjects()).resolves.toEqual([
      expect.objectContaining({ id: secondaryProject }),
    ]);
    await expect(rpc.portal.allInvoices()).resolves.toEqual([
      expect.objectContaining({ id: foreignInvoice }),
    ]);
    await expect(
      rpc.portal.projectAssets({ projectId: b.project }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
}
