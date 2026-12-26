import { createHmac, randomUUID } from "node:crypto";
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
import * as drizzle from "@/db/createDrizzleClient";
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

async function review(draft: { id: string }) {
  const [row] = (await rpc.listTeam({ digestId: draft.id })).items;
  return { id: draft.id, reviewHash: row!.reviewHash! };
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
      await sql`UPDATE projects SET status = 'in_progress' WHERE id IN (${a.project}, ${b.project})`;
    }, 30_000);
    afterAll(stopIsolationDatabase);

    beforeEach(async () => {
      resetRuntime();
      vi.stubEnv("STATUS_DIGEST_DELIVERY_SECRET", "isolation-journal-key");
      vi.stubEnv("GEMINI_API_KEY", "");
      vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example.invalid");
      vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "isolation");
      become(b.owner, b.id);
      await sql`DELETE FROM status_digests`;
      await sql`DELETE FROM bounced_emails`;
      await sql`DELETE FROM activity_logs WHERE metadata->>'entity_type' = 'status_digest'`;
    });

    afterEach(() => {
      vi.useRealTimers();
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

    it("redacts the assigned client profile and linked contact names under agency RLS", async () => {
      vi.stubEnv("GEMINI_API_KEY", "fixture");
      const profile = "Deliberately Distinct Profile";
      const contact = "Linked Billing Contact";
      const profileFragment = profile + " shared feedback.";
      const originalEmail = emailFor(b.clientUser);
      await sql`UPDATE users SET name = ${profile} WHERE id = ${b.clientUser}`;
      await sql`UPDATE contacts SET client_id = ${b.client}, name = ${contact} WHERE id = ${b.contact}`;
      await sql`UPDATE assets SET name = ${profileFragment + " " + contact}, created_at = '2026-12-18T00:00:00Z' WHERE id = ${b.asset}`;
      integrations.fetch.mockResolvedValueOnce(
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
        become(b.member, b.id);
        await expect(generate(b.project)).resolves.toMatchObject({
          method: "gemini",
        });
        const sent = String(integrations.fetch.mock.calls[0]?.[1]?.body);
        expect(sent).toContain("shared feedback");
        expect(sent).not.toContain(profile);
        expect(sent).not.toContain(contact);
      } finally {
        await sql`UPDATE users SET name = ${originalEmail} WHERE id = ${b.clientUser}`;
        await sql`UPDATE contacts SET client_id = NULL, name = ${b.name} WHERE id = ${b.contact}`;
        await sql`UPDATE assets SET name = ${b.name}, created_at = now() WHERE id = ${b.asset}`;
      }
    });

    it("publishes the reviewed legacy row with trailing whitespace", async () => {
      const draft = await generate(b.project);
      await sql`UPDATE status_digests SET summary_markdown = 'Legacy summary  ', change_orders_json = '["Legacy order  "]'::jsonb WHERE id = ${draft.id}`;
      await expect(rpc.publish(await review(draft))).resolves.toMatchObject({
        outcome: "sent",
      });
      const [stored] =
        await sql`SELECT summary_markdown, change_orders_json FROM status_digests WHERE id = ${draft.id}`;
      expect(stored).toEqual({
        summary_markdown: "Legacy summary  ",
        change_orders_json: ["Legacy order  "],
      });
    });

    it("allows member edits and requires an owner or admin to publish the reviewed revision", async () => {
      become(b.member, b.id);
      const draft = await generate(b.project);
      const originalReview = await review(draft);
      await rpc.edit({
        id: draft.id,
        revision: draft.revision,
        ...copy,
      });
      await expect(rpc.publish(await review(draft))).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      become(b.owner, b.id);
      await expect(rpc.publish(originalReview)).rejects.toMatchObject({
        code: "CONFLICT",
      });
      expect(integrations.send).not.toHaveBeenCalled();
      expect(await rpc.publish(await review(draft))).toMatchObject({
        outcome: "sent",
      });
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
      const [stored] =
        await sql`SELECT summary_markdown, change_orders_json::text AS orders FROM status_digests WHERE id = ${draft.id}`;
      async function writeLegacyContent(summary: string, orders: string) {
        // Emulate a Phase 13 edit while keeping the revision guard active for app calls.
        await sql.begin(async (tx) => {
          await tx`ALTER TABLE status_digests DISABLE TRIGGER phase14_advance_digest_revision`;
          await tx`UPDATE status_digests SET summary_markdown = ${summary}, change_orders_json = ${orders}::jsonb WHERE id = ${draft.id}`;
          await tx`ALTER TABLE status_digests ENABLE TRIGGER phase14_advance_digest_revision`;
        });
        const [row] = (await rpc.listTeam({ digestId: draft.id })).items;
        expect(row?.revision).toBe(draft.revision);
      }
      await writeLegacyContent("Unreviewed summary", stored!.orders);
      await expect(rpc.publish(input)).rejects.toMatchObject({
        code: "CONFLICT",
      });
      await writeLegacyContent(
        stored!.summary_markdown,
        '["Unreviewed order"]',
      );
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
        error: { message: "failure", statusCode: 422 },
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

    it("records successful delivery without raw PII and prevents another send", async () => {
      const draft = await generate(b.project);
      await rpc.publish(await review(draft));
      const [[digest], logs] = await Promise.all([
        rpc.listTeam({ digestId: draft.id }).then((result) => result.items),
        sql`SELECT event_type, metadata FROM activity_logs WHERE org_id = ${b.id} AND metadata->>'entity_type' = 'status_digest' AND metadata->>'entity_id' = ${draft.id}`,
      ]);
      expect(digest).toMatchObject({ emailOutcome: "email_sent" });
      expect(logs).toContainEqual(
        expect.objectContaining({ event_type: "email_sent" }),
      );
      expect(JSON.stringify(logs)).not.toContain(emailFor(b.clientUser));
      await expect(rpc.retryEmail({ id: draft.id })).rejects.toMatchObject({
        code: "CONFLICT",
      });
      expect(integrations.send).toHaveBeenCalledOnce();
    });

    it("preserves delivery history through Supabase key rotation with a dedicated journal key", async () => {
      vi.stubEnv("STATUS_DIGEST_DELIVERY_SECRET", "isolation-journal-key");
      const draft = await generate(b.project);
      await rpc.publish(await review(draft));
      vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "rotated-fixture-key");
      await expect(rpc.retryEmail({ id: draft.id })).rejects.toMatchObject({
        code: "CONFLICT",
      });
      expect(integrations.send).toHaveBeenCalledOnce();
    });

    it("requires a dedicated journal key before publishing", async () => {
      const draft = await generate(b.project);
      vi.stubEnv("STATUS_DIGEST_DELIVERY_SECRET", "");
      await expect(rpc.publish(await review(draft))).rejects.toMatchObject({
        code: "PRECONDITION_FAILED",
      });
      expect(integrations.send).not.toHaveBeenCalled();
    });

    it("fails closed when the dedicated key becomes unavailable before retry", async () => {
      const draft = await generate(b.project);
      integrations.send.mockResolvedValueOnce({ error: { statusCode: 422 } });
      await rpc.publish(await review(draft));
      vi.stubEnv("STATUS_DIGEST_DELIVERY_SECRET", "");
      await expect(rpc.retryEmail({ id: draft.id })).rejects.toMatchObject({
        code: "PRECONDITION_FAILED",
      });
      expect(integrations.send).toHaveBeenCalledOnce();
    });

    it.each(["malformed entry", "rotated key"])(
      "blocks retry even with confirmation when the journal has a %s",
      async (scenario) => {
        const draft = await generate(b.project);
        integrations.send.mockResolvedValueOnce({
          error: { message: "fixture failure", statusCode: 422 },
        });
        await expect(rpc.publish(await review(draft))).resolves.toMatchObject({
          outcome: "published_email_failed",
        });
        if (scenario === "rotated key") {
          vi.stubEnv("STATUS_DIGEST_DELIVERY_SECRET", "changed-journal-key");
        } else {
          // Seed a legacy journal entry through the fixture connection.
          await sql`INSERT INTO activity_logs (org_id, project_id, actor_id, event_type, metadata)
            VALUES (${b.id}, ${b.project}, ${b.owner}, 'unknown_event', ${JSON.stringify(
              {
                entity_type: "status_digest",
                entity_id: draft.id,
              },
            )}::jsonb)`;
        }
        const [row] = (await rpc.listTeam({ digestId: draft.id })).items;
        expect(row?.emailOutcome).toBe("email_unavailable");
        await expect(
          rpc.retryEmail({
            id: draft.id,
            confirmResendAfterUnknown: true,
          }),
        ).rejects.toMatchObject({
          code: "CONFLICT",
          message: expect.stringContaining("could not be verified"),
        });
        expect(integrations.send).toHaveBeenCalledOnce();
      },
    );

    it("blocks retries for signed legacy rows without authenticated ordering", async () => {
      const draft = await generate(b.project);
      const windowStartedAt = Date.now() - 25 * 60 * 60 * 1000;
      const recipientHash = "a".repeat(64);
      const signature = createHmac("sha256", "isolation-journal-key")
        .update(
          JSON.stringify([
            "status-digest-entry",
            b.id,
            b.project,
            draft.id,
            "email_failed",
            recipientHash,
            windowStartedAt,
          ]),
        )
        .digest("hex");
      await sql.begin(async (tx) => {
        await tx`UPDATE status_digests SET status = 'sent', sent_at = now() WHERE id = ${draft.id}`;
        await tx`INSERT INTO activity_logs (org_id, project_id, actor_id, event_type, metadata)
          VALUES (${b.id}, ${b.project}, ${b.owner}, 'email_failed', ${JSON.stringify(
            {
              entity_type: "status_digest",
              entity_id: draft.id,
              outcome: "email_failed",
              recipientHash,
              windowStartedAt,
              signature,
            },
          )}::jsonb)`;
      });
      await expect(rpc.retryEmail({ id: draft.id })).rejects.toMatchObject({
        code: "CONFLICT",
        message: expect.stringContaining("could not be verified"),
      });
      expect(integrations.send).not.toHaveBeenCalled();
    });

    it("keeps a late provider acceptance uncertain and requires confirmation beyond the deduplication window", async () => {
      const draft = await generate(b.project);
      const input = await review(draft);
      vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
      let accept!: () => void;
      let markStarted!: () => void;
      const started = new Promise<void>((resolve) => {
        markStarted = resolve;
      });
      integrations.send.mockImplementationOnce(async () => {
        await new Promise<void>((resolve) => {
          accept = resolve;
          markStarted();
        });
        return { error: null };
      });
      const publishing = rpc.publish(input);
      await started;
      await vi.advanceTimersByTimeAsync(8_001);
      await expect(publishing).resolves.toMatchObject({
        outcome: "published_email_unknown",
      });
      accept();
      const [row] = (await rpc.listTeam({ digestId: draft.id })).items;
      expect(row?.emailOutcome).toBe("email_unknown");
      vi.setSystemTime(Date.now() + 24 * 60 * 60 * 1000);
      await expect(rpc.retryEmail({ id: draft.id })).rejects.toMatchObject({
        code: "CONFLICT",
      });
      expect(integrations.send).toHaveBeenCalledOnce();
      await expect(
        rpc.retryEmail({ id: draft.id, confirmResendAfterUnknown: true }),
      ).resolves.toMatchObject({ outcome: "sent" });
      expect(integrations.send.mock.calls[0]?.[1]).not.toEqual(
        integrations.send.mock.calls[1]?.[1],
      );
    }, 15_000);

    it.each([null, 429, 503])(
      "classifies a provider response with status %s as uncertain",
      async (statusCode) => {
        const draft = await generate(b.project);
        integrations.send.mockResolvedValueOnce({
          error: { message: "fixture", statusCode },
        });
        await expect(rpc.publish(await review(draft))).resolves.toMatchObject({
          outcome: "published_email_unknown",
        });
        const [row] = (await rpc.listTeam({ digestId: draft.id })).items;
        expect(row?.emailOutcome).toBe("email_unknown");
        await expect(rpc.retryEmail({ id: draft.id })).resolves.toMatchObject({
          outcome: "sent",
        });
        expect(integrations.send.mock.calls[0]?.[1]).toEqual(
          integrations.send.mock.calls[1]?.[1],
        );
      },
    );

    it("keeps an earlier uncertain acceptance after a rejection on the same key", async () => {
      const draft = await generate(b.project);
      vi.useFakeTimers({ toFake: ["Date"] });
      integrations.send
        .mockRejectedValueOnce(new Error("Connection dropped"))
        .mockResolvedValueOnce({ error: { statusCode: 401 } });
      await expect(rpc.publish(await review(draft))).resolves.toMatchObject({
        outcome: "published_email_unknown",
      });
      await expect(rpc.retryEmail({ id: draft.id })).resolves.toMatchObject({
        outcome: "published_email_unknown",
      });
      expect(integrations.send.mock.calls[0]?.[1]).toEqual(
        integrations.send.mock.calls[1]?.[1],
      );
      vi.setSystemTime(Date.now() + 24 * 60 * 60 * 1000 + 1);
      await expect(rpc.retryEmail({ id: draft.id })).rejects.toMatchObject({
        code: "CONFLICT",
      });
      expect(integrations.send).toHaveBeenCalledTimes(2);
    });

    it("allows a fresh key after sequential definitive rejections", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      const draft = await generate(b.project);
      integrations.send
        .mockResolvedValueOnce({ error: { statusCode: 422 } })
        .mockResolvedValueOnce({ error: { statusCode: 422 } });
      await expect(rpc.publish(await review(draft))).resolves.toMatchObject({
        outcome: "published_email_failed",
      });
      await expect(rpc.retryEmail({ id: draft.id })).resolves.toMatchObject({
        outcome: "published_email_failed",
      });
      expect(integrations.send.mock.calls[0]?.[1]).toEqual(
        integrations.send.mock.calls[1]?.[1],
      );
      vi.setSystemTime(Date.now() + 24 * 60 * 60 * 1000 + 1);
      await expect(rpc.retryEmail({ id: draft.id })).resolves.toMatchObject({
        outcome: "sent",
      });
      expect(integrations.send.mock.calls[1]?.[1]).not.toEqual(
        integrations.send.mock.calls[2]?.[1],
      );
    });

    it.each([false, true])(
      "preserves uncertainty after reversed sends when result and recovery commits are blocked (%s)",
      async (blockCommits) => {
        vi.useFakeTimers({ toFake: ["Date"] });
        const draft = await generate(b.project);
        const input = await review(draft);
        const earlyWaiting = Promise.withResolvers<void>();
        const releaseEarly = Promise.withResolvers<void>();
        const original = drizzle.withSystemRLS;
        const transactions = vi
          .spyOn(drizzle, "withSystemRLS")
          .mockImplementationOnce(original)
          .mockImplementationOnce(async (callback) => {
            earlyWaiting.resolve();
            await releaseEarly.promise;
            return original(callback);
          });
        integrations.send
          .mockRejectedValueOnce(new Error("Later request lost its response"))
          .mockResolvedValueOnce({ error: { statusCode: 422 } });
        if (blockCommits) {
          await sql`CREATE FUNCTION fail_reversed_send_commit() RETURNS trigger LANGUAGE plpgsql AS $$
          BEGIN RAISE EXCEPTION 'reversed send journal commit fixture'; END $$`;
          await sql`CREATE CONSTRAINT TRIGGER fail_reversed_send_commit AFTER INSERT ON activity_logs
          DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
          WHEN (NEW.event_type = 'email_unknown')
          EXECUTE FUNCTION fail_reversed_send_commit()`;
        }
        const early = rpc.publish(input);
        try {
          await earlyWaiting.promise;
          await expect(rpc.retryEmail({ id: draft.id })).resolves.toMatchObject(
            {
              outcome: "published_email_unknown",
            },
          );
          if (blockCommits) {
            // The second sender reserved, tried to commit its result, and tried recovery.
            expect(transactions).toHaveBeenCalledTimes(5);
            const entries = await sql`SELECT event_type FROM activity_logs
            WHERE metadata->>'entity_id' = ${draft.id} ORDER BY (metadata->>'sequence')::integer`;
            expect(entries.map((entry) => entry.event_type)).toEqual([
              "email_attempt",
              "email_attempt",
            ]);
            await sql`DROP TRIGGER fail_reversed_send_commit ON activity_logs`;
          }
          releaseEarly.resolve();
          await expect(early).resolves.toMatchObject({
            outcome: "published_email_unknown",
          });
          expect(integrations.send.mock.calls[0]?.[1]).toEqual(
            integrations.send.mock.calls[1]?.[1],
          );
          const [row] = (await rpc.listTeam({ digestId: draft.id })).items;
          expect(row?.emailOutcome).toBe("email_unknown");
          const rejected =
            await sql`SELECT id FROM activity_logs WHERE metadata->>'entity_id' = ${draft.id} AND event_type = 'email_failed'`;
          expect(rejected).toHaveLength(0);
          vi.setSystemTime(Date.now() + 24 * 60 * 60 * 1000 + 1);
          await expect(rpc.retryEmail({ id: draft.id })).rejects.toMatchObject({
            code: "CONFLICT",
            message: expect.stringContaining("Delivery is uncertain"),
          });
          expect(integrations.send).toHaveBeenCalledTimes(2);
        } finally {
          releaseEarly.resolve();
          await early.catch(() => {});
          transactions.mockRestore();
          if (blockCommits) {
            await sql`DROP TRIGGER IF EXISTS fail_reversed_send_commit ON activity_logs`;
            await sql`DROP FUNCTION fail_reversed_send_commit()`;
          }
        }
      },
    );

    it("fails closed when an older signed rejection is copied into a newer row", async () => {
      const draft = await generate(b.project);
      integrations.send
        .mockResolvedValueOnce({ error: { statusCode: 422 } })
        .mockRejectedValueOnce(new Error("Connection dropped"));
      await rpc.publish(await review(draft));
      await expect(rpc.retryEmail({ id: draft.id })).resolves.toMatchObject({
        outcome: "published_email_unknown",
      });
      await sql`INSERT INTO activity_logs (org_id, project_id, actor_id, event_type, metadata, created_at)
        SELECT org_id, project_id, actor_id, event_type, metadata, now() + interval '1 hour'
        FROM activity_logs WHERE metadata->>'entity_id' = ${draft.id} AND event_type = 'email_failed'`;
      const [row] = (await rpc.listTeam({ digestId: draft.id })).items;
      expect(row?.emailOutcome).toBe("email_unavailable");
      await expect(
        rpc.retryEmail({ id: draft.id, confirmResendAfterUnknown: true }),
      ).rejects.toMatchObject({ code: "CONFLICT" });
      expect(integrations.send).toHaveBeenCalledTimes(2);
    });

    it("uses signed sequence order even when the clock moves backward between results", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      const draft = await generate(b.project);
      integrations.send
        .mockResolvedValueOnce({ error: { statusCode: 422 } })
        .mockRejectedValueOnce(new Error("Connection dropped"));
      await rpc.publish(await review(draft));
      vi.setSystemTime(Date.now() - 60_000);
      await expect(rpc.retryEmail({ id: draft.id })).resolves.toMatchObject({
        outcome: "published_email_unknown",
      });
      const events =
        await sql`SELECT event_type FROM activity_logs WHERE metadata->>'entity_id' = ${draft.id} ORDER BY (metadata->>'sequence')::integer`;
      expect(events.map((row) => row.event_type)).toEqual([
        "email_attempt",
        "email_failed",
        "email_attempt",
        "email_unknown",
      ]);
      const [row] = (await rpc.listTeam({ digestId: draft.id })).items;
      expect(row?.emailOutcome).toBe("email_unknown");
      vi.setSystemTime(Date.now() + 25 * 60 * 60 * 1000);
      await expect(rpc.retryEmail({ id: draft.id })).rejects.toMatchObject({
        code: "CONFLICT",
      });
    });

    it("rejects duplicate sequence numbers in otherwise valid signed rows", async () => {
      const draft = await generate(b.project);
      integrations.send.mockRejectedValueOnce(new Error("Connection dropped"));
      await rpc.publish(await review(draft));
      const [row] = await sql<
        {
          metadata: {
            recipientHash: string;
            windowStartedAt: number;
            sequence: number;
          };
        }[]
      >`SELECT metadata FROM activity_logs
        WHERE metadata->>'entity_id' = ${draft.id} AND event_type = 'email_unknown'`;
      const { recipientHash, windowStartedAt, sequence } = row!.metadata;
      expect(sequence).toBe(2);
      const id = randomUUID();
      const createdAt = new Date().toISOString().replace("Z", "000Z");
      const signature = createHmac("sha256", "isolation-journal-key")
        .update(
          JSON.stringify([
            "status-digest-entry-v2",
            b.id,
            b.project,
            draft.id,
            id,
            createdAt,
            sequence,
            "email_unknown",
            recipientHash,
            windowStartedAt,
          ]),
        )
        .digest("hex");
      await sql`INSERT INTO activity_logs (id, org_id, project_id, actor_id, event_type, created_at, metadata)
        VALUES (${id}, ${b.id}, ${b.project}, ${b.owner}, 'email_unknown', ${createdAt}::timestamptz, ${JSON.stringify(
          {
            entity_type: "status_digest",
            entity_id: draft.id,
            id,
            createdAt,
            sequence,
            outcome: "email_unknown",
            recipientHash,
            windowStartedAt,
            signature,
          },
        )}::jsonb)`;
      await expect(
        rpc.retryEmail({ id: draft.id, confirmResendAfterUnknown: true }),
      ).rejects.toMatchObject({
        code: "CONFLICT",
        message: expect.stringContaining("could not be verified"),
      });
      expect(integrations.send).toHaveBeenCalledOnce();
    });

    it("fails closed if a journal row timestamp differs by even one microsecond", async () => {
      const draft = await generate(b.project);
      integrations.send.mockResolvedValueOnce({ error: { statusCode: 422 } });
      await rpc.publish(await review(draft));
      await sql`UPDATE activity_logs SET created_at = created_at + interval '1 microsecond'
        WHERE metadata->>'entity_id' = ${draft.id} AND event_type = 'email_failed'`;
      const [row] = (await rpc.listTeam({ digestId: draft.id })).items;
      expect(row?.emailOutcome).toBe("email_unavailable");
      await expect(rpc.retryEmail({ id: draft.id })).rejects.toMatchObject({
        code: "CONFLICT",
      });
      expect(integrations.send).toHaveBeenCalledOnce();
    });

    it.each([false, true])(
      "treats a post-send journal commit failure as uncertain, even when recovery fails (%s)",
      async (blockRecovery) => {
        const draft = await generate(b.project);
        await sql`CREATE FUNCTION fail_digest_journal_commit() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'journal commit fixture'; END $$`;
        await sql.unsafe(`CREATE CONSTRAINT TRIGGER fail_digest_journal_commit AFTER INSERT ON activity_logs
          DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
          WHEN (NEW.event_type IN (${blockRecovery ? "'email_sent', 'email_unknown'" : "'email_sent'"}))
          EXECUTE FUNCTION fail_digest_journal_commit()`);
        try {
          await expect(rpc.publish(await review(draft))).resolves.toMatchObject(
            { outcome: "published_email_unknown" },
          );
          expect(integrations.send).toHaveBeenCalledOnce();
          const events =
            await sql`SELECT event_type FROM activity_logs WHERE metadata->>'entity_id' = ${draft.id} ORDER BY (metadata->>'sequence')::integer`;
          expect(events.map((row) => row.event_type)).toEqual(
            blockRecovery
              ? ["email_attempt"]
              : ["email_attempt", "email_unknown"],
          );
          const [row] = (await rpc.listTeam({ digestId: draft.id })).items;
          expect(row?.emailOutcome).toBe("email_unknown");
          vi.useFakeTimers({ toFake: ["Date"] });
          vi.setSystemTime(Date.now() + 24 * 60 * 60 * 1000 + 1);
          await expect(rpc.retryEmail({ id: draft.id })).rejects.toMatchObject({
            code: "CONFLICT",
          });
          expect(integrations.send).toHaveBeenCalledOnce();
        } finally {
          await sql`DROP TRIGGER fail_digest_journal_commit ON activity_logs`;
          await sql`DROP FUNCTION fail_digest_journal_commit()`;
        }
      },
    );

    it.each(["recipient changed", "window expired"])(
      "uses a fresh attempt key when the %s",
      async (scenario) => {
        vi.useFakeTimers({ toFake: ["Date"] });
        const draft = await generate(b.project);
        integrations.send.mockResolvedValueOnce({
          error: { message: "fixture failure", statusCode: 422 },
        });
        await expect(rpc.publish(await review(draft))).resolves.toMatchObject({
          outcome: "published_email_failed",
        });
        try {
          if (scenario === "recipient changed") {
            await sql`UPDATE clients SET email = 'revised@example.invalid' WHERE id = ${b.client}`;
          } else {
            vi.setSystemTime(Date.now() + 24 * 60 * 60 * 1000 + 1);
          }
          await expect(rpc.retryEmail({ id: draft.id })).resolves.toMatchObject(
            { outcome: "sent" },
          );
          expect(integrations.send.mock.calls[0]?.[1]).not.toEqual(
            integrations.send.mock.calls[1]?.[1],
          );
        } finally {
          await sql`UPDATE clients SET email = ${emailFor(b.clientUser)} WHERE id = ${b.client}`;
        }
      },
    );

    it("rejects publishing after the client has been archived", async () => {
      const draft = await generate(b.project);
      const input = await review(draft);
      await sql`UPDATE clients SET lifecycle_status = 'archived' WHERE id = ${b.client}`;
      try {
        await expect(rpc.publish(input)).rejects.toMatchObject({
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
