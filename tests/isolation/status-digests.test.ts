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
import { become, integrations, resetRuntime } from "./runtime";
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
  dualMember,
  emailFor,
  secondaryClient,
  secondaryProject,
  seedIsolationFixtures,
} from "./fixtures";
import { statusDigestsRouter } from "@/features/status-digests/server/router";
import {
  createWeeklyDraft,
  listWeeklyTargets,
  previousDigestWeek,
} from "@/features/status-digests/server/weekly";

const rpc = statusDigestsRouter.createCaller({
  userId: b.owner,
  orgId: b.id,
  role: "owner",
  availableOrgs: [],
});
const period = { periodStart: "2026-12-14", periodEnd: "2026-12-20" };
const copy = {
  summaryMarkdown: "Reviewed summary",
  changeOrders: ["Reviewed request"],
};

function generate(projectId: string) {
  return rpc.generate({ projectId, ...period });
}

async function review(draft: { id: string; revision: string }) {
  const [row] = (await rpc.listTeam({ digestId: draft.id })).items;
  return {
    id: draft.id,
    revision: draft.revision,
    reviewed: {
      summaryMarkdown: row!.summaryMarkdown,
      changeOrders: row!.changeOrders,
    },
  };
}

describe.runIf(hasPostgres18)(
  "status digests with real database policies",
  () => {
    beforeAll(async () => {
      await startIsolationDatabase();
      await seedIsolationFixtures();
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
      await sql`UPDATE projects SET status = 'in_progress' WHERE id IN (${a.project}, ${b.project})`;
    }, 30_000);
    afterAll(stopIsolationDatabase);

    beforeEach(async () => {
      resetRuntime();
      vi.stubEnv("GEMINI_API_KEY", "");
      vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example.invalid");
      vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "isolation");
      become(b.owner, b.id);
      await sql`DELETE FROM status_digests`;
      await sql`DELETE FROM bounced_emails`;
    });

    afterEach(() => {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    });

    it("rejects missing, stale, and malformed active workspaces even for a two-org user", async () => {
      for (const org of ["", "broken-cookie", secondaryClient]) {
        become(dualMember, org);
        await expect(rpc.listTeam({})).rejects.toMatchObject({
          code: "FORBIDDEN",
        });
      }
    });

    it("lists only the selected organization and denies cross-org generation or edits", async () => {
      const foreign = await generate(b.project);
      become(dualMember, a.id);
      const local = await generate(a.project);
      expect((await rpc.listTeam({})).items.map((item) => item.id)).toEqual([
        local.id,
      ]);
      await expect(generate(b.project)).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
      await expect(
        rpc.edit({ id: foreign.id, revision: foreign.revision, ...copy }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
    });

    it("keeps edits within a member's existing project access", async () => {
      const unassigned = await generate(secondaryProject);
      become(b.member, b.id);
      expect((await rpc.listTeam({})).items).toEqual([]);
      await expect(
        rpc.edit({ id: unassigned.id, revision: unassigned.revision, ...copy }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
    });

    it("only shows sent digests for the exact client, even within the same organization", async () => {
      const mine = await generate(b.project);
      const peer = await generate(secondaryProject);
      expect(await rpc.publish(await review(peer))).toMatchObject({
        outcome: "sent",
      });
      become(a.owner, a.id);
      const foreign = await generate(a.project);
      await rpc.publish(await review(foreign));
      become(b.clientUser, b.id);
      expect((await rpc.listPortal({})).items).toEqual([]);
      expect((await rpc.listPortal({ digestId: peer.id })).items).toEqual([]);
      await expect(rpc.listTeam({})).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      become(b.admin, b.id);
      await rpc.publish(await review(mine));
      become(b.clientUser, b.id);
      expect((await rpc.listPortal({})).items.map((row) => row.id)).toEqual([
        mine.id,
      ]);
    });

    it("uses only date-bounded, client-facing project facts for Gemini", async () => {
      vi.stubEnv("GEMINI_API_KEY", "fake");
      const ready = "Specific delivery milestone";
      const old = "Old delivery should not appear";
      const proof = "Please increase the logo size";
      const recipient = "Boundary Recipient";
      const boundary = "z".repeat(280) + " boundaryfragment@example.invalid";
      await sql`UPDATE clients SET contact_name = ${recipient} WHERE id = ${b.client}`;
      const hidden = "Hidden proof comment";
      const resolvedReply = "Keep my earlier resolved note out";
      const updated = "New review date";
      await sql.begin(async (tx) => {
        await tx`UPDATE milestones SET status = 'done', completed = true, completed_at = '2026-12-18T00:00:00Z', title = ${ready} WHERE id = ${b.milestone}`;
        await tx`INSERT INTO milestones (org_id, project_id, title, status, completed, completed_at, "order") VALUES (${b.id}, ${b.project}, ${old}, 'done', true, '2026-12-13T23:59:59Z', 2)`;
        const [milestone] =
          await tx`INSERT INTO milestones (org_id, project_id, title, "order")
          VALUES (${b.id}, ${b.project}, ${updated}, 3) RETURNING id`;
        await tx`INSERT INTO activity_logs (org_id, project_id, actor_id, event_type, metadata, created_at)
          VALUES (${b.id}, ${b.project}, ${b.owner}, 'milestone_updated', ${JSON.stringify({ milestoneId: milestone?.id })}::jsonb, '2026-12-16T00:00:00Z')`;
        await tx`UPDATE assets SET approval_status = 'changes_requested', created_at = '2026-12-18T00:00:00Z' WHERE id = ${b.asset}`;
        const [thread] =
          await tx`INSERT INTO comments (org_id, project_id, asset_id, author_id, body, created_at)
          VALUES (${b.id}, ${b.project}, ${b.asset}, ${b.owner}, 'Agency proof thread', '2026-12-18T00:00:00Z') RETURNING id`;
        const [resolved] =
          await tx`INSERT INTO comments (org_id, project_id, asset_id, author_id, body, resolved, created_at)
          VALUES (${b.id}, ${b.project}, ${b.asset}, ${b.owner}, 'Resolved proof thread', true, '2026-12-18T00:00:00Z') RETURNING id`;
        await tx`INSERT INTO comments (org_id, project_id, asset_id, author_id, body, parent_id, hidden, created_at) VALUES
        (${b.id}, ${b.project}, ${b.asset}, ${b.clientUser}, ${proof + " " + recipient + " " + boundary}, ${thread!.id}, false, '2026-12-18T00:00:00Z'),
        (${b.id}, ${b.project}, ${b.asset}, ${b.clientUser}, ${resolvedReply}, ${resolved!.id}, false, '2026-12-18T00:00:00Z'),
        (${b.id}, ${b.project}, ${b.asset}, ${b.clientUser}, ${boundary}, NULL, false, '2026-12-18T00:00:00Z'),
        (${b.id}, ${b.project}, ${b.asset}, ${b.clientUser}, ${hidden}, NULL, true, '2026-12-18T00:00:00Z')`;
        await tx`UPDATE project_notes SET content = 'private project information' WHERE id = ${b.note}`;
        await tx`UPDATE client_notes SET content = 'private client information' WHERE id = ${b.note}`;
        await tx`INSERT INTO time_entries (org_id, project_id, user_id, description, duration_minutes, entry_date, hourly_rate_cents, currency)
        VALUES (${b.id}, ${b.project}, ${b.owner}, 'private hour details', 60, '2026-12-18', 51447, 'USD')`;
      });
      integrations.fetch.mockImplementationOnce(async () =>
        Response.json({
          candidates: [
            {
              finishReason: "STOP",
              content: { parts: [{ text: JSON.stringify(copy) }] },
            },
          ],
        }),
      );
      try {
        await expect(generate(b.project)).resolves.toMatchObject({
          method: "gemini",
        });
        const request = integrations.fetch.mock.calls[0]?.[1];
        const body = String(request?.body);
        expect(body).toContain(ready);
        expect(body).toContain(proof);
        expect(body).toContain(updated);
        for (const value of [
          old,
          hidden,
          resolvedReply,
          recipient,
          "boundaryfragment",
          "Agency proof thread",
          "private project information",
          "private client information",
          "51447",
          "private hour details",
          a.name,
          "Restricted project",
        ]) {
          expect(body).not.toContain(value);
        }
      } finally {
        await sql`UPDATE clients SET contact_name = NULL WHERE id = ${b.client}`;
        await sql`DELETE FROM time_entries WHERE org_id = ${b.id} AND description = 'private hour details'`;
        await sql`DELETE FROM comments WHERE org_id = ${b.id} AND body IN (${proof + " " + recipient + " " + boundary}, ${boundary}, ${hidden}, ${resolvedReply}, 'Agency proof thread', 'Resolved proof thread')`;
        await sql`DELETE FROM activity_logs WHERE org_id = ${b.id} AND event_type = 'milestone_updated'`;
        await sql`DELETE FROM milestones WHERE org_id = ${b.id} AND title IN (${old}, ${updated})`;
        await sql`UPDATE milestones SET status = 'todo', completed = false, completed_at = NULL, title = ${b.name} WHERE id = ${b.milestone}`;
        await sql`UPDATE assets SET approval_status = 'pending_review', created_at = now() WHERE id = ${b.asset}`;
      }
    });

    it("allows member edits and requires an owner or admin to publish the reviewed revision", async () => {
      become(b.member, b.id);
      const draft = await generate(b.project);
      const edited = await rpc.edit({
        id: draft.id,
        revision: draft.revision,
        ...copy,
      });
      await expect(
        rpc.publish({
          id: draft.id,
          revision: edited.revision,
          reviewed: copy,
        }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      become(b.owner, b.id);
      await expect(rpc.publish(await review(draft))).rejects.toMatchObject({
        code: "CONFLICT",
      });
      expect(integrations.send).not.toHaveBeenCalled();
      expect(
        await rpc.publish({
          id: draft.id,
          revision: edited.revision,
          reviewed: copy,
        }),
      ).toMatchObject({ outcome: "sent" });
      const mail = integrations.send.mock.calls[0]?.[0];
      expect(mail).toMatchObject({ to: emailFor(b.clientUser) });
      expect(mail?.text).toContain(
        `/switch-org/open?orgId=${b.id}&next=%2Fportal%2Fdigests`,
      );
      expect(mail?.text).not.toContain(copy.summaryMarkdown);
    });

    it("publishes a bounced client's digest without contacting Resend", async () => {
      const draft = await generate(b.project);
      vi.stubEnv("RESEND_API_KEY", "");
      await sql`INSERT INTO bounced_emails (email, bounce_type) VALUES (${emailFor(b.clientUser)}, 'permanent')`;
      await expect(rpc.publish(await review(draft))).resolves.toMatchObject({
        outcome: "suppressed",
      });
      expect(integrations.send).not.toHaveBeenCalled();
      become(b.clientUser, b.id);
      expect((await rpc.listPortal({})).items.map((row) => row.id)).toContain(
        draft.id,
      );
    });

    it("rejects changes to either reviewed field even without a revision bump", async () => {
      const draft = await generate(b.project);
      const input = await review(draft);
      await sql`UPDATE status_digests SET summary_markdown = 'Unreviewed summary' WHERE id = ${draft.id}`;
      await expect(rpc.publish(input)).rejects.toMatchObject({
        code: "CONFLICT",
      });
      await sql`UPDATE status_digests SET summary_markdown = ${input.reviewed.summaryMarkdown}, change_orders_json = '["Unreviewed order"]'::jsonb WHERE id = ${draft.id}`;
      await expect(rpc.publish(input)).rejects.toMatchObject({
        code: "CONFLICT",
      });
      expect(integrations.send).not.toHaveBeenCalled();
    });

    it("keeps an unconfigured draft retryable and commits before sending", async () => {
      const draft = await generate(b.project);
      const input = await review(draft);
      vi.stubEnv("RESEND_API_KEY", "");
      await expect(rpc.publish(input)).rejects.toMatchObject({
        code: "PRECONDITION_FAILED",
      });
      expect(integrations.send).not.toHaveBeenCalled();
      expect(
        (await rpc.listTeam({ status: "draft" })).items.map((row) => row.id),
      ).toEqual([draft.id]);
      vi.stubEnv("RESEND_API_KEY", "synthetic");
      let statusAtSend: string | undefined;
      integrations.send.mockImplementationOnce(async () => {
        const [row] =
          await sql`SELECT status FROM status_digests WHERE id = ${draft.id}`;
        statusAtSend = row?.status;
        return { error: null };
      });
      await expect(rpc.publish(input)).resolves.toMatchObject({
        outcome: "sent",
      });
      expect(statusAtSend).toBe("sent");
    });

    it("keeps the portal live after email failure and retries with the digest key", async () => {
      const draft = await generate(b.project);
      integrations.send.mockResolvedValueOnce({
        error: { message: "failure" },
      });
      await expect(rpc.publish(await review(draft))).resolves.toMatchObject({
        outcome: "published_email_failed",
      });
      become(b.clientUser, b.id);
      expect((await rpc.listPortal({ digestId: draft.id })).items).toHaveLength(
        1,
      );
      become(b.member, b.id);
      await expect(rpc.retryEmail({ id: draft.id })).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      become(b.owner, b.id);
      await expect(rpc.retryEmail({ id: draft.id })).resolves.toMatchObject({
        outcome: "sent",
      });
      expect(integrations.send.mock.calls[0]?.[1]).toEqual(
        integrations.send.mock.calls[1]?.[1],
      );
    });

    it("rejects publishing after the client has been archived", async () => {
      const draft = await generate(b.project);
      await sql`UPDATE clients SET lifecycle_status = 'archived' WHERE id = ${b.client}`;
      try {
        await expect(rpc.publish(await review(draft))).rejects.toMatchObject({
          code: "PRECONDITION_FAILED",
        });
        expect(integrations.send).not.toHaveBeenCalled();
      } finally {
        await sql`UPDATE clients SET lifecycle_status = 'active' WHERE id = ${b.client}`;
      }
    });

    it("serializes simultaneous publishes so only one reaches Resend", async () => {
      const draft = await generate(b.project);
      const input = await review(draft);
      const outcomes = await Promise.allSettled([
        rpc.publish(input),
        rpc.publish(input),
      ]);
      expect(outcomes).toEqual(
        expect.arrayContaining([
          { status: "fulfilled", value: { id: draft.id, outcome: "sent" } },
          {
            status: "rejected",
            reason: expect.objectContaining({ code: "CONFLICT" }),
          },
        ]),
      );
      expect(integrations.send).toHaveBeenCalledOnce();
    });

    it("fails closed for an ambiguous client identity in one workspace", async () => {
      const draft = await generate(b.project);
      await rpc.publish(await review(draft));
      await sql`UPDATE clients SET user_id = ${b.clientUser} WHERE id = ${secondaryClient}`;
      try {
        become(b.clientUser, b.id);
        await expect(rpc.listPortal({})).rejects.toMatchObject({
          code: "FORBIDDEN",
        });
      } finally {
        await sql`UPDATE clients SET user_id = ${dualClient} WHERE id = ${secondaryClient}`;
      }
    });

    it("creates one weekly draft per project and preserves edits when the job reruns", async () => {
      expect(previousDigestWeek(new Date("2026-12-21T07:00:00Z"))).toEqual(
        period,
      );
      const targets = await listWeeklyTargets();
      expect(targets.map((target) => target.projectId)).toEqual([
        a.project,
        b.project,
        secondaryProject,
      ]);
      const target = targets.find(
        (candidate) => candidate.projectId === b.project,
      )!;
      await Promise.all([
        createWeeklyDraft(target, period),
        createWeeklyDraft(target, period),
      ]);
      const [draft] = (await rpc.listTeam({ status: "draft" })).items;
      expect(draft).toBeDefined();
      await rpc.edit({ id: draft!.id, revision: draft!.revision, ...copy });
      await createWeeklyDraft(target, period);
      expect((await rpc.listTeam({})).items).toMatchObject([
        { id: draft!.id, status: "draft", ...copy },
      ]);
      expect(integrations.send).not.toHaveBeenCalled();
    });
  },
);
