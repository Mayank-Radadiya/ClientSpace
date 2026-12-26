import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { subscribeToFileChanges } from "@/lib/realtime-file-subscription";
import { isValidElement } from "react";
import { renderToBuffer } from "@react-pdf/renderer";
import { expect, it, vi } from "vitest";
import {
  createFileVersion,
  getUploadToken,
} from "@/features/files/server/actions";
import { updateAssetStatusAction } from "@/features/portal/server/actions";
import {
  getCachedMilestones,
  getCachedProject,
} from "@/features/projects/server/cache";
import {
  generateProjectPdf,
  sendReportToClient,
} from "@/features/projects/server/reportActions";
import {
  a,
  b,
  dualMember,
  emailFor,
  foreignInvoice,
  secondaryProject,
} from "./fixtures";
import { become, integrations } from "./runtime";
import { isolationPool as sql } from "./database";
import { uploadInput } from "./inputs";
import type { IsolationCaller } from "./two-organizations.test";

vi.mock("@react-pdf/renderer", async (importOriginal) => {
  const renderer = await importOriginal<typeof import("@react-pdf/renderer")>();
  return { ...renderer, renderToBuffer: vi.fn(renderer.renderToBuffer) };
});

function renderedText(node: unknown): string {
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(renderedText).join("\n");
  return isValidElement<{ children?: unknown }>(node)
    ? renderedText(node.props.children)
    : "";
}

const reportInput = { projectId: b.project, sections: ["invoices" as const] };
const fixtureId = "10000000-0000-4000-8000-000000000901";

export function testProjectRegressions(rpc: IsolationCaller) {
  it("rejects legacy foreign project clients for PDF and email even when the detail cache is warm", async () => {
    become(dualMember, a.id);
    const ctx = { orgId: a.id, userId: dualMember };
    const input = { projectId: a.project, sections: ["overview" as const] };
    const warm = await getCachedProject(ctx, a.project);
    expect(warm?.client?.email).toBe(emailFor(a.clientUser));
    try {
      await sql`UPDATE projects SET client_id = ${b.client} WHERE id = ${a.project}`;
      for (const report of [generateProjectPdf, sendReportToClient]) {
        await expect(report(input)).resolves.toMatchObject({ success: false });
      }
      expect(renderToBuffer).not.toHaveBeenCalled();
      expect(integrations.send).not.toHaveBeenCalled();

      integrations.cache.clear();
      expect((await getCachedProject(ctx, a.project))?.client).toBeUndefined();
    } finally {
      await sql`UPDATE projects SET client_id = ${a.client} WHERE id = ${a.project}`;
    }
  });

  it("rejects a revoked project client before generating or sending a report", async () => {
    become(a.owner, a.id);
    const input = { projectId: a.project, sections: ["overview" as const] };
    try {
      await sql`UPDATE clients SET status = 'revoked' WHERE id = ${a.client}`;
      await expect(generateProjectPdf(input)).resolves.toMatchObject({
        success: false,
      });
      await expect(sendReportToClient(input)).resolves.toMatchObject({
        success: false,
      });
      expect(renderToBuffer).not.toHaveBeenCalled();
      expect(integrations.send).not.toHaveBeenCalled();
    } finally {
      await sql`UPDATE clients SET status = 'active' WHERE id = ${a.client}`;
    }
  });

  it("only emails invoice totals for the current client on the project", async () => {
    become(b.owner, b.id);
    try {
      await sql`UPDATE invoices SET project_id = ${b.project} WHERE id = ${foreignInvoice}`;
      await expect(sendReportToClient(reportInput)).resolves.toEqual({
        success: true,
      });
      expect(integrations.send).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          to: emailFor(b.clientUser),
        }),
      );
      const text = renderedText(vi.mocked(renderToBuffer).mock.lastCall?.[0]);
      expect(text).toMatch(/USD\s*35\.00/);
      expect(text).not.toMatch(/USD\s*44\.00/);
    } finally {
      await sql`UPDATE invoices SET project_id = ${secondaryProject} WHERE id = ${foreignInvoice}`;
    }
  });

  it("cancels delivery if the recipient is revoked during rendering", async () => {
    become(b.owner, b.id);
    vi.mocked(renderToBuffer).mockImplementationOnce(async () => {
      await sql`UPDATE clients SET status = 'revoked' WHERE id = ${b.client}`;
      return Buffer.from("test-rendered-pdf");
    });
    try {
      await expect(sendReportToClient(reportInput)).resolves.toMatchObject({
        success: false,
      });
      expect(renderToBuffer).toHaveBeenCalledOnce();
      expect(integrations.send).not.toHaveBeenCalled();
    } finally {
      await sql`UPDATE clients SET status = 'active' WHERE id = ${b.client}`;
    }
  });

  it("renders the selected file and activity sections with the current snapshot date", async () => {
    become(b.owner, b.id);
    await expect(
      generateProjectPdf({
        projectId: b.project,
        sections: ["files", "activity"],
      }),
    ).resolves.toMatchObject({ success: true, filename: "org-b-report.pdf" });
    const text = renderedText(vi.mocked(renderToBuffer).mock.lastCall?.[0]);
    expect(text).toContain("Files & Approvals");
    expect(text).toContain("Recent Activity (up to 50 events)");
    expect(text).toContain(
      `Project status as of ${new Date().toISOString().slice(0, 10)}`,
    );
    expect(text).not.toMatch(
      /Invoice Summary|Milestone Summary|Project Overview/,
    );
  });

  it("serves stable organization facets and searches tenant clients and literal tags", async () => {
    become(b.owner, b.id);
    const [seededLimit] =
      await sql`INSERT INTO plan_limits (plan, max_projects, max_clients, max_storage_gb, max_members)
      VALUES ('starter', 12, 10, 1, 1)
      ON CONFLICT (plan) DO NOTHING RETURNING max_projects`;
    await sql`INSERT INTO projects (id, org_id, client_id, name, description, deadline, tags)
      VALUES (${fixtureId}, ${b.id}, ${a.client}, 'Legacy project', '', '2030-01-01', ARRAY['launch%tag'])`;
    try {
      const all = await rpc.project.getBootstrap({ limit: 1 });
      expect(all.firstPage.projects).toHaveLength(1);
      expect(all.counts?.total).toBe(3);
      const [plan] =
        await sql`SELECT max_projects FROM plan_limits WHERE plan = 'starter'`;
      expect(all.counts?.planLimit).toBe(plan!.max_projects);
      const byClient = await rpc.project.getBootstrap({
        search: "Other client in B",
      });
      expect(byClient.firstPage.projects.map(({ id }) => id)).toEqual([
        secondaryProject,
      ]);
      expect(byClient.counts).toEqual(all.counts);
      const byTag = await rpc.project.getAll({ search: "%tag" });
      expect(byTag.projects.map(({ id }) => id)).toEqual([fixtureId]);
      expect(byTag.projects[0]?.client).toBeNull();
      const byForeignClient = await rpc.project.getAll({
        search: emailFor(a.clientUser),
      });
      expect(byForeignClient.projects).toEqual([]);
      become(b.member, b.id);
      const assigned = await rpc.project.getBootstrap({});
      expect(assigned.counts).toMatchObject({ total: 1, planLimit: null });
    } finally {
      await sql`DELETE FROM projects WHERE id = ${fixtureId}`;
      if (seededLimit)
        await sql`DELETE FROM plan_limits WHERE plan = 'starter'`;
    }
  });

  it("persists milestone edits and deletes while excluding foreign milestone rows from progress", async () => {
    become(dualMember, a.id);
    const ctx = { orgId: a.id, userId: dualMember };
    await sql`INSERT INTO milestones (id, org_id, project_id, title, completed, status, "order")
      VALUES (${fixtureId}, ${b.id}, ${a.project}, 'Foreign progress', true, 'done', 2)`;
    let createdId: string | undefined;
    try {
      const original = await rpc.project.getAll({});
      expect(
        original.projects.find(({ id }) => id === a.project)?.milestoneProgress,
      ).toBe(0);
      const created = await rpc.milestones.create({
        projectId: a.project,
        title: "Draft",
        order: 3,
      });
      createdId = created!.id;
      const subTasks = [
        { id: "proofread", title: "Proofread", completed: true },
      ];
      await rpc.milestones.update({
        id: createdId,
        title: "Revised",
        status: "in_progress",
        description: "Check dates",
        priority: "high",
        subTasks,
      });
      await expect(getCachedMilestones(ctx, a.project)).resolves.toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: createdId,
            title: "Revised",
            status: "in_progress",
            description: "Check dates",
            priority: "high",
            sub_tasks: subTasks,
          }),
        ]),
      );
      await rpc.milestones.delete({ id: createdId });
      await expect(
        rpc.milestones.list({ projectId: a.project }),
      ).resolves.not.toEqual(
        expect.arrayContaining([expect.objectContaining({ id: createdId })]),
      );
    } finally {
      await sql`DELETE FROM milestones WHERE id = ${fixtureId} OR id = ${createdId ?? fixtureId}`;
    }
  });

  it("leaves persisted tags, status and priority alone when a project is renamed", async () => {
    become(a.owner, a.id);
    await sql`INSERT INTO projects (id, org_id, client_id, name, description, deadline, tags, status, priority)
      VALUES (${fixtureId}, ${a.id}, ${a.client}, 'Project', '', '2030-01-01', ARRAY['existing'], 'in_progress', 'high')`;
    try {
      await expect(
        rpc.projects.update({ id: fixtureId, data: { name: "Renamed" } }),
      ).resolves.toMatchObject({
        name: "Renamed",
        tags: ["existing"],
        status: "in_progress",
        priority: "high",
      });
    } finally {
      await sql`DELETE FROM projects WHERE id = ${fixtureId}`;
    }
  });

  it.each(["approved", "changes_requested"] as const)(
    "refreshes another session's file list after a committed %s change before cache expiration",
    async (status) => {
      become(a.owner, a.id);
      try {
        const before = await rpc.file.list({ projectId: a.project });
        expect(before.items[0]?.approvalStatus).toBe("pending_review");
        become(a.clientUser, a.id);
        // Leave the cache intact to model another session refetching before
        // the queued tag invalidation has propagated.
        await expect(
          updateAssetStatusAction({
            projectId: a.project,
            assetId: a.asset,
            status,
          }),
        ).resolves.toEqual({ success: true });
        expect(integrations.revokeCache).toHaveBeenCalledWith(
          `org-${a.id}-files`,
          { expire: 0 },
        );
        become(a.owner, a.id);
        const supabase = createSupabaseClient(
          "http://127.0.0.1:54321",
          "isolation-browser-key",
        );
        const channel = supabase.channel(`realtime:org-${a.id}-files`);
        const on = vi.spyOn(channel, "on");
        const subscribe = vi
          .spyOn(channel, "subscribe")
          .mockReturnValue(channel);
        const invalidate = vi.fn(({ projectId } = { projectId: a.project }) =>
          rpc.file.list({ projectId }),
        );
        subscribeToFileChanges(supabase, a.id, invalidate);
        expect(subscribe).toHaveBeenCalledOnce();
        expect(on).toHaveBeenCalledExactlyOnceWith(
          "postgres_changes",
          {
            schema: "public",
            event: "*",
            table: "assets",
            filter: `org_id=eq.${a.id}`,
          },
          expect.any(Function),
        );
        on.mock.calls[0]![2]({
          schema: "public",
          table: "assets",
          eventType: "UPDATE",
          new: { id: a.asset, project_id: a.project, approval_status: status },
          old: { id: a.asset },
        });
        expect(invalidate).toHaveBeenCalledExactlyOnceWith({
          projectId: a.project,
        });
        await expect(invalidate.mock.results[0]?.value).resolves.toMatchObject({
          items: [
            expect.objectContaining({ id: a.asset, approvalStatus: status }),
          ],
        });
      } finally {
        await sql`UPDATE assets SET approval_status = 'pending_review' WHERE id = ${a.asset}`;
        await sql`DELETE FROM activity_logs WHERE project_id = ${a.project}
        AND event_type IN ('file_approved', 'changes_requested')`;
      }
    },
  );

  it("appends a replacement in its original folder and resets the approval", async () => {
    become(a.owner, a.id);
    await sql`UPDATE assets SET folder_id = ${a.uploads}, approval_status = 'approved' WHERE id = ${a.asset}`;
    try {
      const target = {
        ...uploadInput,
        existingAssetId: a.asset,
        folderId: a.uploads,
      };
      const upload = await getUploadToken(target);
      expect(upload).toMatchObject({
        success: true,
        data: { folderId: a.uploads },
      });
      const result = await createFileVersion({
        ...target,
        storagePath: upload.data?.storagePath,
      });
      expect(result).toMatchObject({
        success: true,
        data: { assetId: a.asset, versionNumber: 2 },
      });
      const list = await rpc.file.list({
        projectId: a.project,
        folderId: a.uploads,
      });
      expect(list.items).toEqual([
        expect.objectContaining({
          id: a.asset,
          folderId: a.uploads,
          approvalStatus: "pending_review",
          currentVersionId: result.data?.versionId,
          versions: [
            expect.objectContaining({ versionNumber: 2 }),
            expect.objectContaining({ versionNumber: 1 }),
          ],
        }),
      ]);
    } finally {
      await sql`UPDATE assets SET folder_id = null, approval_status = 'pending_review', current_version_id = ${a.version} WHERE id = ${a.asset}`;
      await sql`DELETE FROM file_versions WHERE asset_id = ${a.asset} AND version_number > 1`;
    }
  });
}
