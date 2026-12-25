import { expect, it } from "vitest";
import {
  a,
  b,
  dualClient,
  dualMember,
  foreignInvoice,
  secondaryProject,
  storagePath,
} from "./fixtures";
import { become, integrations } from "./runtime";
import type { IsolationCaller } from "./two-organizations.test";

export function testRouterReads(rpc: IsolationCaller) {
  it("scopes session, dashboard, activity and analytics to the selected membership", async () => {
    become(dualMember, a.id);
    await expect(rpc.auth.me()).resolves.toMatchObject({ id: dualMember });
    await expect(rpc.analytics.getDashboardStats()).resolves.toMatchObject({
      outstandingCents: 1200,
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
      outstandingCents: 4400,
      activeProjects: 1,
    });
    expect((await rpc.activity.getActivityLogs({})).logs).toEqual([
      expect.objectContaining({ id: b.activity }),
    ]);
  });

  it("keeps cached project, file, activity and analytics results separate by user", async () => {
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
    await expect(rpc.notifications.getSlackStatus()).resolves.toEqual({
      connected: false,
    });

    become(b.member, b.id);
    await expect(rpc.notifications.getSlackStatus()).resolves.toEqual({
      connected: true,
    });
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
