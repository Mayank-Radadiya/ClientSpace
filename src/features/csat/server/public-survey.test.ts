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
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  become,
  integrations,
  resetRuntime,
} from "../../../../tests/isolation/runtime";
import {
  hasPostgres18,
  installStorageLock,
  isolationPool as sql,
  startIsolationDatabase,
  stopIsolationDatabase,
} from "../../../../tests/isolation/database";
import {
  a,
  b,
  dualClient,
  dualMember,
  secondaryClient,
  seedIsolationFixtures,
} from "../../../../tests/isolation/fixtures";
import { issueSurveyToken } from "./token";
import { getSurveyStatus, submitSurvey } from "./public-survey";
import { csatRouter } from "./router";
import { projectsRouter } from "@/features/projects/server/projectsRouter";
import { switchOrgAction } from "@/components/global/org-switcher/actions";

const target = { orgId: a.id, projectId: a.project, clientId: a.client };
const feedback = { score: "5", comment: "<strong>Review</strong>" };
const caller = csatRouter.createCaller({
  orgId: b.id,
  userId: b.owner,
  role: "owner",
  availableOrgs: [],
});
const page = { page: 1, pageSize: 10 };

beforeEach(() => {
  resetRuntime();
  vi.stubEnv("INTERNAL_API_SECRET", "test-only-secret");
});
afterEach(() => vi.unstubAllEnvs());

it("denies analytics to an owner whose active membership is a client", async () => {
  become(dualClient, b.id);
  await expect(caller.getPulseSummary(page)).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
});

describe.runIf(hasPostgres18)("CSAT on PostgreSQL 18", () => {
  beforeAll(async () => {
    await startIsolationDatabase();
    await installStorageLock();
    await seedIsolationFixtures();
    const connection = await sql.reserve();
    try {
      await connection.unsafe(
        readFileSync(
          new URL(
            "../../../../supabase/migrations/phase13-p4-features-rls.sql",
            import.meta.url,
          ),
          "utf8",
        ),
      );
    } finally {
      connection.release();
    }
    integrations.useDatabaseMemberships = true;
  }, 30_000);
  afterAll(stopIsolationDatabase);

  it.each([
    ["missing", ""],
    ["malformed", "malformed-org-id"],
    ["stale", b.id],
  ])(
    "requires confirmation before serving Pulse with a %s workspace cookie",
    async (_scenario, selection) => {
      become(a.owner, selection);
      const request = {
        ...page,
        workspace: { orgId: a.id, userId: a.owner },
      };
      await expect(caller.getPulseSummary(request)).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      await expect(
        caller.sendSurveyForProject({ projectId: a.project }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      expect(integrations.send).not.toHaveBeenCalled();

      await expect(
        switchOrgAction(a.id, "/analytics/pulse"),
      ).rejects.toMatchObject({
        digest: expect.stringContaining(";/analytics/pulse;"),
      });
      await expect(caller.getPulseSummary(request)).resolves.toHaveProperty(
        "responseCount",
      );
    },
  );

  it.each(["Resend", "signing"])(
    "commits a completed project despite a %s failure",
    async (failure) => {
      become(b.owner, b.id);
      const projectCaller = projectsRouter.createCaller({
        orgId: b.id,
        userId: b.owner,
        role: "owner",
        availableOrgs: [],
      });
      if (failure === "signing") vi.stubEnv("INTERNAL_API_SECRET", undefined);
      else
        integrations.send.mockRejectedValueOnce(
          new Error("Mocked Resend failure"),
        );
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      try {
        await expect(
          projectCaller.update({
            id: b.project,
            data: { status: "completed" },
          }),
        ).resolves.toMatchObject({ status: "completed" });
        expect(
          await sql`SELECT status FROM projects WHERE id = ${b.project}`,
        ).toEqual([{ status: "completed" }]);
        expect(warn).toHaveBeenCalledWith(
          "[csat] Completion survey could not be sent.",
        );
        expect(integrations.send).toHaveBeenCalledTimes(
          failure === "Resend" ? 1 : 0,
        );
      } finally {
        warn.mockRestore();
        await sql`UPDATE projects SET status = 'in_progress' WHERE id = ${b.project}`;
      }
    },
  );

  it("stores exactly one immutable response under concurrent and sequential replay", async () => {
    const token = issueSurveyToken({
      orgId: b.id,
      projectId: b.project,
      clientId: b.client,
    });
    const tokenHash = createHash("sha256").update(token).digest("hex");
    expect(await getSurveyStatus(token)).toBe("ready");
    expect(
      await sql`SELECT id FROM csat_responses WHERE token_hash = ${tokenHash}`,
    ).toEqual([]);

    const results = await Promise.all([
      submitSurvey(token, feedback),
      submitSurvey(token, feedback),
    ]);
    expect(results.sort()).toEqual(["already-submitted", "submitted"]);
    expect(await submitSurvey(token, feedback)).toBe("already-submitted");
    expect(await getSurveyStatus(token)).toBe("already-submitted");
    expect(
      await sql`SELECT score, comment FROM csat_responses WHERE token_hash = ${tokenHash}`,
    ).toEqual([{ score: 5, comment: "<strong>Review</strong>" }]);
    await sql`DELETE FROM csat_responses WHERE token_hash = ${tokenHash}`;
  });

  it.each([
    ["cross-organization project", { ...target, projectId: b.project }],
    [
      "different same-organization client",
      { ...target, clientId: secondaryClient },
    ],
  ])("rejects a valid signature for a %s", async (_label, claims) => {
    const token = issueSurveyToken(claims);
    await expect(getSurveyStatus(token)).resolves.toBe("unavailable");
    await expect(submitSurvey(token, feedback)).resolves.toBe("unavailable");
  });

  it.each([
    [
      "archived project",
      sql`UPDATE projects SET status = 'archived' WHERE id = ${a.project}`,
      sql`UPDATE projects SET status = 'in_progress' WHERE id = ${a.project}`,
    ],
    [
      "revoked client",
      sql`UPDATE clients SET status = 'revoked' WHERE id = ${a.client}`,
      sql`UPDATE clients SET status = 'active' WHERE id = ${a.client}`,
    ],
    [
      "archived client",
      sql`UPDATE clients SET lifecycle_status = 'archived' WHERE id = ${a.client}`,
      sql`UPDATE clients SET lifecycle_status = 'active' WHERE id = ${a.client}`,
    ],
  ])(
    "rejects links when the %s changes after issuance",
    async (_label, revoke, restore) => {
      const token = issueSurveyToken(target);
      await revoke;
      try {
        await expect(getSurveyStatus(token)).resolves.toBe("unavailable");
        await expect(submitSurvey(token, feedback)).resolves.toBe(
          "unavailable",
        );
      } finally {
        await restore;
      }
    },
  );

  it("keeps the active organization summary empty even when the member can read the other organization", async () => {
    const token = issueSurveyToken(target);
    await expect(submitSurvey(token, feedback)).resolves.toBe("submitted");
    try {
      become(dualMember, a.id);
      await expect(caller.getPulseSummary(page)).resolves.toMatchObject({
        responseCount: 1,
        averageScore: 5,
      });

      become(dualMember, b.id);
      await expect(caller.getPulseSummary(page)).resolves.toMatchObject({
        averageScore: null,
        responseCount: 0,
        recentResponses: [],
      });
      await expect(
        caller.getPulseSummary({
          ...page,
          workspace: { orgId: a.id, userId: dualMember },
        }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    } finally {
      const tokenHash = createHash("sha256").update(token).digest("hex");
      await sql`DELETE FROM csat_responses WHERE token_hash = ${tokenHash}`;
    }
  });

  it("derives scores, buckets and stable pages in the chosen organization", async () => {
    const recorded = await Promise.all(
      [feedback, { score: "1" }, { score: "3" }, { score: "4" }].map(
        (response) => submitSurvey(issueSurveyToken(target), response),
      ),
    );
    expect(recorded).toEqual([
      "submitted",
      "submitted",
      "submitted",
      "submitted",
    ]);
    become(dualMember, a.id);
    const first = await caller.getPulseSummary({ page: 1, pageSize: 2 });
    const second = await caller.getPulseSummary({ page: 2, pageSize: 2 });
    expect(first).toMatchObject({
      averageScore: 3.25,
      responseCount: 4,
      distribution: [
        { score: 1, count: 1 },
        { score: 2, count: 0 },
        { score: 3, count: 1 },
        { score: 4, count: 1 },
        { score: 5, count: 1 },
      ],
      buckets: { detractors: 1, passives: 1, promoters: 2 },
      hasMore: true,
    });
    expect(second.hasMore).toBe(false);
    const rows = [...first.recentResponses, ...second.recentResponses];
    expect(new Set(rows.map(({ id }) => id)).size).toBe(4);
    expect(rows.find((row) => row.score === 5)).toMatchObject({
      projectLabel: expect.any(String),
      clientLabel: expect.any(String),
      comment: "<strong>Review</strong>",
    });
  });

  it("rejects an out-of-range score and oversized comments before recording feedback", async () => {
    const token = issueSurveyToken(target);
    await expect(submitSurvey(token, { score: "0" })).resolves.toBe(
      "invalid-input",
    );
    await expect(
      submitSurvey(token, { score: "5", comment: "x".repeat(1001) }),
    ).resolves.toBe("invalid-input");
    await expect(getSurveyStatus(token)).resolves.toBe("ready");
  });

  it("emails a usable link to the authorized project's client without inserting a response", async () => {
    become(dualMember, a.id);
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://clientspace.example.test");
    integrations.send.mockResolvedValueOnce({
      data: { id: "email" },
      error: null,
    });

    await expect(
      caller.sendSurveyForProject({ projectId: b.project }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(integrations.send).not.toHaveBeenCalled();
    await expect(
      caller.sendSurveyForProject({ projectId: a.project }),
    ).resolves.toEqual({ status: "sent" });
    const [client] =
      await sql`SELECT email FROM clients WHERE id = ${a.client}`;
    expect(integrations.send).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        to: client!.email,
        text: expect.stringContaining("https://clientspace.example.test/csat/"),
      }),
    );
    const match = String(integrations.send.mock.calls[0]?.[0].text).match(
      /\/csat\/([\w.-]+)/,
    );
    await expect(getSurveyStatus(match![1]!)).resolves.toBe("ready");
  });

  it("suppresses permanent bounces without asking Resend to send", async () => {
    become(a.owner, a.id);
    await sql`INSERT INTO bounced_emails (email, bounce_type)
      SELECT lower(email), 'permanent' FROM clients WHERE id = ${a.client}`;
    await expect(
      caller.sendSurveyForProject({ projectId: a.project }),
    ).resolves.toEqual({
      status: "suppressed",
    });
    expect(integrations.send).not.toHaveBeenCalled();
  });

  it("declines delivery to an archived client whose login is active", async () => {
    become(b.owner, b.id);
    await sql`UPDATE clients SET lifecycle_status = 'archived' WHERE id = ${b.client}`;
    try {
      await expect(
        caller.sendSurveyForProject({ projectId: b.project }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
      expect(integrations.send).not.toHaveBeenCalled();
    } finally {
      await sql`UPDATE clients SET lifecycle_status = 'active' WHERE id = ${b.client}`;
    }
  });

  it("rejects sending from a client account", async () => {
    become(dualClient, b.id);
    await expect(
      caller.sendSurveyForProject({ projectId: b.project }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(integrations.send).not.toHaveBeenCalled();
  });
});
