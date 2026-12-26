import { afterEach, expect, it, vi } from "vitest";

type Run = (context: {
  step: { run: <T>(key: string, fn: () => Promise<T>) => Promise<T> };
}) => Promise<unknown>;
const fixture = vi.hoisted(() => ({
  handler: undefined as Run | undefined,
  write: vi.fn(),
}));
vi.mock("@/inngest/client", () => ({
  inngest: {
    createFunction: (_options: unknown, _trigger: unknown, run: Run) => {
      fixture.handler = run;
    },
  },
}));
vi.mock("@/db", () => ({
  db: {
    select: () => ({
      from: () => ({
        innerJoin: () => ({
          where: async () => [{ projectId: "project", orgId: "org" }],
        }),
      }),
    }),
    insert: () => ({ values: fixture.write }),
  },
}));
vi.mock("@/features/projects/lib/compileHealthMetrics", () => ({
  compileHealthMetrics: async () => ({
    projectName: "Fixture",
    milestoneCompletionRate: 0,
    completedMilestones: 0,
    totalMilestones: 0,
  }),
}));

import "./projectHealthAnalysis";

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  fixture.write.mockClear();
});

it.each(["null metadata", "provider failure", "no configuration"])(
  "preserves project health for %s",
  async (scenario) => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv(
      "GEMINI_API_KEY",
      scenario === "no configuration" ? "" : "fixture",
    );
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockResolvedValueOnce(
        scenario === "null metadata"
          ? Response.json({
              usageMetadata: { promptTokenCount: null, totalTokenCount: 9 },
              candidates: [
                {
                  content: {
                    parts: [
                      {
                        text: '{"riskScore":"low","summary":"Provider result"}',
                      },
                    ],
                  },
                },
              ],
            })
          : new Response(null, { status: 503 }),
      );
    vi.stubGlobal("fetch", fetch);
    const run = fixture.handler!({ step: { run: (_key, fn) => fn() } });
    if (scenario !== "no configuration") {
      await vi.waitFor(() => expect(warn).toHaveBeenCalledOnce());
      await vi.advanceTimersByTimeAsync(30_000);
    }
    await run;
    expect(fetch).toHaveBeenCalledTimes(
      scenario === "no configuration" ? 0 : 2,
    );
    expect(fixture.write).toHaveBeenCalledWith(
      expect.objectContaining(
        scenario === "null metadata"
          ? {
              riskScore: "low",
              summary: "Provider result",
              rawMetrics: expect.objectContaining({
                tokenUsage: {
                  promptTokens: 0,
                  completionTokens: 0,
                  totalTokens: 9,
                },
              }),
            }
          : {
              riskScore: "medium",
              summary: expect.stringContaining("unavailable"),
            },
      ),
    );
  },
);
