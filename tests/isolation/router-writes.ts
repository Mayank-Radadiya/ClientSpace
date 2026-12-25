import { expect, it } from "vitest";
import { a, b, dualMember, emailFor, storagePath } from "./fixtures";
import { become, integrations } from "./runtime";
import { isolationPool as sql } from "./database";
import {
  brandingInput,
  contactInput,
  invoiceInput,
  projectInput,
  uploadInput,
} from "./inputs";
import type { IsolationCaller } from "./two-organizations.test";

export function testRouterWrites(rpc: IsolationCaller) {
  it("does not change the other organization's rows even for a dual member", async () => {
    become(dualMember, a.id);
    await expect(
      rpc.clientNotes.update({ noteId: b.note, content: "Wrong tenant" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      rpc.clientNotes.delete({ noteId: b.note }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      rpc.clients.archiveClient({ clientId: b.client }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      rpc.clients.deleteClient({ clientId: b.client }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      rpc.comments.resolveAnnotation({ commentId: b.comment }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(rpc.contacts.delete({ id: b.contact })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(
      rpc.contracts.update({ contractId: b.contract, title: "Wrong tenant" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      rpc.contracts.voidContract({ contractId: b.contract }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      rpc.files.delete({ projectId: b.project, assetId: b.asset }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      rpc.file.deleteAsset({ projectId: a.project, assetId: b.asset }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      rpc.invoices.regeneratePdf({ id: b.invoice }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      rpc.invoices.update({ id: b.invoice, status: "paid" }),
    ).rejects.toThrow("Failed to update invoice status.");
    expect(integrations.remove).not.toHaveBeenCalled();
    expect(integrations.send).not.toHaveBeenCalled();

    await expect(
      rpc.invoices.delete({ invoiceIds: [b.invoice] }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    await rpc.milestones.delete({ id: b.milestone });
    await rpc.activity.markRead({ notificationId: b.notification });
    await rpc.activity.markAllRead();

    expect(
      await sql`SELECT read FROM notifications WHERE id = ${a.notification}`,
    ).toEqual([{ read: true }]);
    expect(
      await sql`SELECT read FROM notifications WHERE id = ${b.notification}`,
    ).toEqual([{ read: false }]);
    expect(
      await sql`SELECT status, pdf_status FROM invoices WHERE id = ${b.invoice}`,
    ).toEqual([{ status: "sent", pdf_status: "ready" }]);
    expect(
      await sql`SELECT title FROM milestones WHERE id = ${b.milestone}`,
    ).toEqual([{ title: b.name }]);
    expect(
      await sql`SELECT resolved FROM comments WHERE id = ${b.comment}`,
    ).toEqual([{ resolved: false }]);
    expect(
      await sql`SELECT deleted_at FROM assets WHERE id = ${b.asset}`,
    ).toEqual([{ deleted_at: null }]);
    expect(
      await sql`SELECT title FROM contracts WHERE id = ${b.contract}`,
    ).toEqual([{ title: b.name }]);
    expect(
      await sql`SELECT name FROM contacts WHERE id = ${b.contact}`,
    ).toEqual([{ name: b.name }]);
  });

  it("rejects foreign client, project, asset, comment and assignee references", async () => {
    become(dualMember, a.id);
    await expect(
      rpc.clientNotes.create({ clientId: b.client, content: "Wrong tenant" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      rpc.comments.createAnnotation({
        assetId: b.asset,
        body: "Wrong tenant",
        x: 1,
        y: 1,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      rpc.comments.createReply({ parentId: b.comment, body: "Wrong tenant" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      rpc.contacts.create({ ...contactInput, clientId: b.client }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      rpc.contacts.update({
        ...contactInput,
        id: a.contact,
        clientId: b.client,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      rpc.contracts.create({ clientId: b.client, title: "Wrong tenant" }),
    ).rejects.toThrow("Client not found");
    await expect(
      rpc.contracts.create({
        clientId: a.client,
        projectId: b.project,
        title: "Wrong tenant",
      }),
    ).rejects.toThrow("Project not found");
    await expect(
      rpc.invoices.create({ ...invoiceInput, clientId: b.client }),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: expect.stringContaining("Client not found"),
    });
    await expect(
      rpc.invoices.create({ ...invoiceInput, projectId: b.project }),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: expect.stringContaining("Project not found"),
    });
    await expect(
      rpc.files.create({
        ...uploadInput,
        existingAssetId: b.asset,
        storagePath: storagePath(b),
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      rpc.milestones.create({
        projectId: b.project,
        title: "Wrong tenant",
        order: 0,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      rpc.milestones.update({ id: a.milestone, assigneeId: b.member }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      rpc.projectNotes.upsert({
        projectId: b.project,
        content: "Wrong tenant",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      rpc.projects.create({ ...projectInput, clientId: b.client }),
    ).rejects.toThrow("Failed to create project");
    await expect(
      rpc.project.create({ ...projectInput, clientId: b.client }),
    ).rejects.toThrow("Failed to create project");
    await expect(
      rpc.projects.update({ id: a.project, data: { clientId: b.client } }),
    ).rejects.toThrow("Failed to update project");
    await expect(
      rpc.projects.inviteMember({
        projectId: b.project,
        email: emailFor(a.member),
      }),
    ).rejects.toThrow("Project not found");
    await expect(
      rpc.projects.inviteMember({
        projectId: a.project,
        email: emailFor(b.member),
      }),
    ).rejects.toThrow("not a team member");

    expect(
      await sql`SELECT client_id FROM projects WHERE id = ${a.project}`,
    ).toEqual([{ client_id: a.client }]);
    expect(
      await sql`SELECT client_id FROM contacts WHERE id = ${a.contact}`,
    ).toEqual([{ client_id: a.client }]);
    expect(
      await sql`SELECT assignee_id FROM milestones WHERE id = ${a.milestone}`,
    ).toEqual([{ assignee_id: null }]);
    expect(
      await sql`SELECT count(*)::int AS count FROM invoices WHERE org_id = ${a.id}`,
    ).toEqual([{ count: 1 }]);
    expect(integrations.objectInfo).not.toHaveBeenCalled();
  });

  it("allows an administrator to configure their own organization and issue a local invoice", async () => {
    become(a.admin, b.id);
    // A valid cookie value still cannot select an organization without membership.
    await expect(
      rpc.organizations.addEmailDomain({ domain: "org-a.example.invalid" }),
    ).resolves.toMatchObject({ domain: "org-a.example.invalid" });
    await expect(
      rpc.organizations.verifyEmailDomain({}),
    ).resolves.toMatchObject({ verified: true });
    await expect(
      rpc.organizations.removeEmailDomain({}),
    ).resolves.toMatchObject({ success: true });
    await expect(
      rpc.organizations.updateBranding(brandingInput),
    ).resolves.toEqual({ success: true });
    expect(
      await sql`SELECT brand_name, custom_email_domain FROM organizations WHERE id = ${a.id}`,
    ).toEqual([
      { brand_name: brandingInput.brandName, custom_email_domain: null },
    ]);
    expect(
      await sql`SELECT brand_name, custom_email_domain FROM organizations WHERE id = ${b.id}`,
    ).toEqual([
      { brand_name: null, custom_email_domain: "org-b.example.invalid" },
    ]);

    const invoice = await rpc.invoices.create(invoiceInput);
    expect(invoice).toMatchObject({
      orgId: a.id,
      projectId: a.project,
      clientId: a.client,
      number: 1001,
    });
    expect(
      await sql`SELECT actor_id, project_id, metadata FROM activity_logs
        WHERE org_id = ${a.id} AND event_type = 'invoice_created'`,
    ).toEqual([
      {
        actor_id: a.admin,
        project_id: a.project,
        metadata: { event: "invoice.created", invoiceNumber: 1001 },
      },
    ]);
    expect(
      await sql`SELECT next_invoice_number FROM organizations WHERE id = ${a.id}`,
    ).toEqual([{ next_invoice_number: 1002 }]);
  });

  it("scopes preference updates by user and organization", async () => {
    const event = "invoice.overdue";
    const aPrefs = { in_app: false, email: false, slack: true };
    const bPrefs = { in_app: true, email: true, slack: true };
    become(dualMember, a.id);
    await rpc.notifications.updatePreferences({
      preferences: { [event]: aPrefs },
    });
    become(dualMember, b.id);
    await expect(rpc.notifications.getPreferences()).resolves.toMatchObject({
      preferences: { [event]: bPrefs },
    });
    // The existing storage schema permits only one row per user. A write in B
    // must never work around that constraint by changing the preference in A.
    await expect(
      rpc.notifications.updatePreferences({ preferences: { [event]: bPrefs } }),
    ).rejects.toThrow();
    become(dualMember, a.id);
    await expect(rpc.notifications.getPreferences()).resolves.toMatchObject({
      preferences: { [event]: aPrefs },
    });
    become(a.admin, a.id);
    await expect(rpc.notifications.getPreferences()).resolves.toMatchObject({
      preferences: { [event]: bPrefs },
    });
  });

  it("lets an assigned member select an in-org milestone assignee", async () => {
    become(a.member, a.id);
    await expect(
      rpc.milestones.update({ id: a.milestone, assigneeId: a.admin }),
    ).resolves.toMatchObject({ assigneeId: a.admin });
    for (const userId of [b.member, a.clientUser]) {
      await expect(
        rpc.milestones.update({ id: a.milestone, assigneeId: userId }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    }
    await expect(
      rpc.milestones.update({ id: b.milestone, assigneeId: a.admin }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("keeps administrator project state transitions off the member update path", async () => {
    become(a.member, a.id);
    await expect(
      rpc.projects.create({ ...projectInput, status: "completed" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      rpc.projects.update({ id: a.project, data: { status: "completed" } }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      rpc.projects.update({ id: a.project, data: { status: "archived" } }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      rpc.projects.update({ id: a.project, data: { status: "in_progress" } }),
    ).resolves.toMatchObject({ status: "in_progress" });
  });
  it.each(["completed", "archived"] as const)(
    "allows member edits when status is already %s",
    async (status) => {
      await sql`UPDATE projects SET status = ${status} WHERE id = ${a.project}`;
      become(a.member, a.id);
      await expect(
        rpc.projects.update({
          id: a.project,
          data: { status, name: "Edited project" },
        }),
      ).resolves.toMatchObject({ name: "Edited project", status });
      await expect(
        rpc.projects.update({
          id: a.project,
          data: { status: status === "completed" ? "archived" : "completed" },
        }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    },
  );
}
