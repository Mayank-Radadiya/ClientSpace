import { createHash, randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { resendInviteAction } from "@/features/clients/server/actions";
import {
  getInvitationByToken,
  reserveInvitationByToken,
} from "@/features/clients/server/queries";
import { a, b, dualMember, emailFor, storagePath } from "./fixtures";
import { become, integrations } from "./runtime";
import {
  isolationPool as sql,
  projectExistsOnSeparateConnection,
} from "./database";
import {
  brandingInput,
  contactInput,
  invoiceInput,
  projectInput,
  uploadInput,
} from "./inputs";
import type { IsolationCaller } from "./two-organizations.test";

export function testRouterWrites(rpc: IsolationCaller) {
  it("bulk approves only eligible files and leaves unfinished milestones alone", async () => {
    become(a.clientUser, a.id);
    try {
      await expect(
        rpc.portal.bulkApproveForProject({ projectId: a.project }),
      ).resolves.toEqual({
        success: true,
        approvedCount: 1,
        approvedIds: [a.asset],
      });
      expect(
        await sql`SELECT approval_status FROM assets WHERE id = ${a.asset}`,
      ).toEqual([{ approval_status: "approved" }]);
      expect(
        await sql`SELECT completed, status FROM milestones WHERE id = ${a.milestone}`,
      ).toEqual([{ completed: false, status: "todo" }]);
      expect(
        await sql`SELECT event_type FROM activity_logs WHERE project_id = ${a.project}
        AND event_type IN ('file_approved', 'milestone_completed')`,
      ).toEqual([{ event_type: "file_approved" }]);
      expect(integrations.send).not.toHaveBeenCalled();
    } finally {
      await sql`DELETE FROM activity_logs WHERE project_id = ${a.project} AND event_type = 'file_approved'`;
      await sql`UPDATE assets SET approval_status = 'pending_review' WHERE id = ${a.asset}`;
    }
  });

  it.each(["owner", "admin"] as const)(
    "expires a warm project list after an authorized %s delete",
    async (role) => {
      become(a[role], a.id);
      const [fixture] =
        await sql`INSERT INTO projects (org_id, client_id, name, description, deadline)
        VALUES (${a.id}, ${a.client}, 'Deletion fixture', '', '2030-01-01') RETURNING id`;
      const id = fixture!.id;
      const listTag = `org-${a.id}-projects`;
      try {
        const before = await rpc.project.getBootstrap({});
        expect(before.firstPage.projects.map(({ id }) => id)).toContain(id);
        expect(integrations.cache.size).toBeGreaterThan(0);
        integrations.revokeCache.mockImplementationOnce(
          (tag: string, profile: unknown) => {
            if (
              tag === listTag &&
              (profile as { expire?: number })?.expire === 0
            ) {
              expect(projectExistsOnSeparateConnection(id)).toBe(false);
              integrations.cache.clear();
            }
          },
        );

        await expect(rpc.projects.delete({ id })).resolves.toEqual({ id });
        expect(integrations.revokeCache).toHaveBeenCalledWith(listTag, {
          expire: 0,
        });
        expect(integrations.revokeCache).toHaveBeenCalledWith(
          `org-${a.id}-project-${id}`,
          { expire: 0 },
        );

        const after = await rpc.project.getBootstrap({});
        expect(after.firstPage.projects.map(({ id }) => id)).not.toContain(id);
        expect(after.counts?.total).toBe(before.counts!.total - 1);
      } finally {
        await sql`DELETE FROM projects WHERE id = ${id}`;
      }
    },
  );

  it("rejects deletion of an authorized project with a foreign milestone", async () => {
    become(a.owner, a.id);
    const [fixture] =
      await sql`INSERT INTO projects (org_id, client_id, name, description, deadline)
      VALUES (${a.id}, ${a.client}, 'Conflicted fixture', '', '2030-01-01') RETURNING id`;
    const id = fixture!.id;
    try {
      const [milestone] =
        await sql`INSERT INTO milestones (org_id, project_id, title, "order")
        VALUES (${b.id}, ${id}, 'Legacy foreign milestone', 1) RETURNING id`;
      await expect(rpc.projects.delete({ id })).rejects.toMatchObject({
        code: "CONFLICT",
        message: expect.stringContaining("linked across organizations"),
      });
      expect(await sql`SELECT id FROM projects WHERE id = ${id}`).toEqual([
        { id },
      ]);
      expect(
        await sql`SELECT org_id FROM milestones WHERE id = ${milestone!.id}`,
      ).toEqual([{ org_id: b.id }]);
      expect(integrations.revokeCache).not.toHaveBeenCalled();
    } finally {
      await sql`DELETE FROM projects WHERE id = ${id}`;
    }
  });

  it.each(["invoices", "contracts"] as const)(
    "suggests archiving a project with linked %s and preserves its records",
    async (table) => {
      become(a.owner, a.id);
      const [fixture] =
        await sql`INSERT INTO projects (org_id, client_id, name, description, deadline)
        VALUES (${a.id}, ${a.client}, 'Linked fixture', '', '2030-01-01') RETURNING id`;
      const id = fixture!.id;
      const linkedId = table === "invoices" ? a.invoice : a.contract;
      try {
        await sql`UPDATE ${sql(table)} SET project_id = ${id} WHERE id = ${linkedId}`;
        await expect(rpc.projects.delete({ id })).rejects.toMatchObject({
          code: "CONFLICT",
          message: expect.stringContaining("Archive"),
        });
        expect(await sql`SELECT id FROM projects WHERE id = ${id}`).toEqual([
          { id },
        ]);
        expect(
          await sql`SELECT project_id FROM ${sql(table)} WHERE id = ${linkedId}`,
        ).toEqual([{ project_id: id }]);
        expect(integrations.revokeCache).not.toHaveBeenCalled();
      } finally {
        await sql`UPDATE ${sql(table)} SET project_id = ${a.project} WHERE id = ${linkedId}`;
        await sql`DELETE FROM projects WHERE id = ${id}`;
      }
    },
  );

  it("prevents the privileged project delete from crossing active organizations", async () => {
    become(dualMember, a.id);
    await expect(rpc.projects.delete({ id: b.project })).rejects.toThrow(
      "Failed to delete project.",
    );
    expect(integrations.revokeCache).not.toHaveBeenCalled();
    expect(await sql`SELECT id FROM projects WHERE id = ${b.project}`).toEqual([
      { id: b.project },
    ]);
  });

  it("paginates the filtered project list using the full creation timestamp", async () => {
    become(a.owner, a.id);
    const prefix = "Keyset fixture ";
    try {
      await sql`INSERT INTO projects (org_id, client_id, name, description, deadline, status, priority, created_at)
        SELECT ${a.id}, ${a.client}, ${prefix} || n, 'Pagination', '2000-01-01',
          'in_progress', 'high', '2026-01-01T01:01:01.123456Z'::timestamptz
          + (n % 4) * interval '1 microsecond'
        FROM generate_series(1, 51) AS n`;
      const filters = {
        search: prefix.trim(),
        status: ["in_progress" as const],
        priority: ["high" as const],
        overdue: true,
      };
      const first = await rpc.project.getAll(filters);
      expect(first.projects).toHaveLength(50);
      expect(first.nextCursor).toBeDefined();
      const next = await rpc.project.getAll({
        ...filters,
        cursor: first.nextCursor,
      });
      expect(next.projects).toHaveLength(1);
      expect(next.nextCursor).toBeUndefined();
      const ordered = await sql`SELECT id FROM projects WHERE org_id = ${a.id}
        AND name LIKE ${prefix + "%"} ORDER BY created_at DESC, id DESC`;
      expect(
        [...first.projects, ...next.projects].map(({ id }) => ({ id })),
      ).toEqual(ordered);
      const excluded = await rpc.project.getAll({
        ...filters,
        status: ["review"],
      });
      expect(excluded.projects).toEqual([]);
    } finally {
      await sql`DELETE FROM projects WHERE org_id = ${a.id} AND name LIKE ${prefix + "%"}`;
    }
  });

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
    await expect(
      rpc.milestones.delete({ id: b.milestone }),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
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
    const bPrefs = { in_app: true, email: false, slack: false };
    const defaults = { in_app: true, email: true, slack: true };
    become(dualMember, a.id);
    await rpc.notifications.updatePreferences({
      preferences: { [event]: aPrefs },
    });
    become(dualMember, b.id);
    await expect(rpc.notifications.getPreferences()).resolves.toMatchObject({
      preferences: { [event]: defaults },
    });
    await expect(
      rpc.notifications.updatePreferences({
        preferences: { [event]: bPrefs },
      }),
    ).resolves.toEqual({ success: true });
    await expect(rpc.notifications.getPreferences()).resolves.toMatchObject({
      preferences: { [event]: bPrefs },
    });
    become(dualMember, a.id);
    await expect(rpc.notifications.getPreferences()).resolves.toMatchObject({
      preferences: { [event]: aPrefs },
    });
    become(a.admin, a.id);
    await expect(rpc.notifications.getPreferences()).resolves.toMatchObject({
      preferences: { [event]: defaults },
    });
  });

  it("merges concurrent first writes by event and channel in the current workspace", async () => {
    become(a.member, a.id);
    const update = (
      preferences: Parameters<
        typeof rpc.notifications.patchPreferences
      >[0]["preferences"],
    ) =>
      rpc.notifications.patchPreferences({ expectedOrgId: a.id, preferences });

    await Promise.all([
      update({ "invoice.overdue": { email: false } }),
      update({ "invoice.overdue": { slack: false } }),
      update({ "invoice.paid": { in_app: false } }),
    ]);
    await expect(rpc.notifications.getPreferences()).resolves.toMatchObject({
      preferences: {
        "invoice.overdue": { in_app: true, email: false, slack: false },
        "invoice.paid": { in_app: false, email: true, slack: true },
      },
    });
    await expect(
      rpc.notifications.patchPreferences({
        expectedOrgId: b.id,
        preferences: { "invoice.overdue": { slack: true } },
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("recovers interrupted invite leases without reopening accepted or expired tokens", async () => {
    const id = randomUUID();
    const token = "lease-fixture-token";
    const hash = createHash("sha256").update(token).digest("hex");
    const email = emailFor(a.clientUser);
    await sql`INSERT INTO invitations (id, org_id, client_id, email, type, token_hash, status, expires_at)
      VALUES (${id}, ${a.id}, ${a.client}, ${email}, 'client', ${hash}, 'in_use', now() + interval '1 hour')`;
    try {
      await expect(getInvitationByToken(token)).resolves.toMatchObject({ id });
      const claims = await Promise.all([
        reserveInvitationByToken(token, email),
        reserveInvitationByToken(token, email),
      ]);
      expect(claims.filter(Boolean)).toHaveLength(1);
      await expect(
        sql`SELECT reserved_at IS NOT NULL AS stamped FROM invitations WHERE id = ${id}`,
      ).resolves.toEqual([{ stamped: true }]);
      await expect(getInvitationByToken(token)).resolves.toBeNull();
      await expect(reserveInvitationByToken(token, email)).resolves.toBeNull();

      await sql`UPDATE invitations SET reserved_at = now() - interval '6 minutes' WHERE id = ${id}`;
      const renewed = await reserveInvitationByToken(token, email);
      expect(renewed).toMatchObject({ id });
      expect(renewed?.reservationVersion).not.toBe(
        claims.find(Boolean)?.reservationVersion,
      );

      await sql`UPDATE invitations SET status = 'accepted', accepted_at = now() WHERE id = ${id}`;
      await expect(reserveInvitationByToken(token, email)).resolves.toBeNull();
      await sql`UPDATE invitations SET status = 'in_use', accepted_at = NULL,
        expires_at = now() - interval '1 minute', reserved_at = NULL WHERE id = ${id}`;
      await expect(reserveInvitationByToken(token, email)).resolves.toBeNull();
      await expect(
        sql`SELECT status, reserved_at FROM invitations WHERE id = ${id}`,
      ).resolves.toEqual([{ status: "in_use", reserved_at: null }]);
    } finally {
      await sql`DELETE FROM invitations WHERE id = ${id}`;
    }
  });

  it("resends a stale claim and rotates the token without touching a live or expired claim", async () => {
    const id = randomUUID();
    const email = emailFor(a.clientUser);
    become(a.admin, a.id);
    vi.stubEnv("RESEND_API_KEY", "local-test-key");
    await sql`INSERT INTO invitations (id, org_id, client_id, email, type, token_hash, status, expires_at, reserved_at)
      VALUES (${id}, ${a.id}, ${a.client}, ${email}, 'client', ${id}, 'in_use', now() + interval '1 hour', now())`;
    try {
      await expect(resendInviteAction(id)).resolves.toHaveProperty("error");
      await sql`UPDATE invitations SET expires_at = now() - interval '1 second', reserved_at = NULL WHERE id = ${id}`;
      await expect(resendInviteAction(id)).resolves.toHaveProperty("error");
      expect(integrations.send).not.toHaveBeenCalled();

      await sql`UPDATE invitations SET expires_at = now() + interval '1 hour' WHERE id = ${id}`;
      await expect(resendInviteAction(id)).resolves.toEqual({
        delivery: "sent",
      });
      const [rotated] =
        await sql`SELECT token_hash, status, reserved_at FROM invitations WHERE id = ${id}`;
      expect(rotated).toMatchObject({ status: "pending", reserved_at: null });
      expect(rotated?.token_hash).not.toBe(id);
      expect(integrations.send).toHaveBeenCalledOnce();
    } finally {
      await sql`DELETE FROM invitations WHERE id = ${id}`;
    }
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
