import { beforeEach, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";

const mocks = vi.hoisted(() => ({
  withRLS: vi.fn(),
  findClient: vi.fn(),
  insert: vi.fn(),
  revalidate: vi.fn(),
  completedSurvey: vi.fn(),
}));
vi.mock("@/db/createDrizzleClient", () => ({ withRLS: mocks.withRLS }));
vi.mock("./cache", () => ({ revalidateProjectCache: mocks.revalidate }));
vi.mock("@/features/csat/server/send-survey", () => ({
  sendSurveyAfterCompletion: mocks.completedSurvey,
}));

import { createProject, updateProject } from "./mutations";

const orgA = "00000000-0000-4000-8000-000000000001";
const orgB = "00000000-0000-4000-8000-000000000002";
const clientA = "00000000-0000-4000-8000-000000000003";
const clientB = "00000000-0000-4000-8000-000000000004";
const session = { orgId: orgA, userId: "owner" };
const input = {
  name: "Website",
  description: "Redesign",
  status: "in_progress",
  priority: "medium",
  deadline: new Date("2027-01-01"),
} as const;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.findClient.mockImplementation(({ where }: { where: SQL }) => {
    const { params } = new PgDialect().sqlToQuery(where);
    return [
      { id: clientA, orgId: orgA },
      { id: clientB, orgId: orgB },
    ].find(({ id, orgId }) => params.includes(id) && params.includes(orgId));
  });
  mocks.insert.mockReturnValue({
    values: vi.fn().mockReturnValue({
      returning: vi.fn().mockResolvedValue([{ id: "project" }]),
    }),
  });
  const tx = {
    query: { clients: { findFirst: mocks.findClient } },
    insert: mocks.insert,
  };
  mocks.withRLS.mockImplementation((_ctx, run: (scope: typeof tx) => unknown) =>
    run(tx),
  );
});

it("rejects a foreign client inside the same RLS transaction used to insert", async () => {
  await expect(
    createProject(session, { ...input, clientId: clientB }),
  ).rejects.toThrow("Client not found");
  expect(mocks.withRLS).toHaveBeenCalledOnce();
  expect(mocks.withRLS).toHaveBeenCalledWith(session, expect.any(Function));
  expect(mocks.insert).not.toHaveBeenCalled();

  await expect(
    createProject(session, { ...input, clientId: clientA }),
  ).resolves.toEqual({ id: "project" });
  expect(mocks.withRLS).toHaveBeenCalledTimes(2);
  expect(mocks.insert).toHaveBeenCalledOnce();
});

it.each([
  ["in_progress", true],
  ["completed", false],
] as const)(
  "sends after commit when completing a project previously %s",
  async (status, shouldSend) => {
    const updated = { id: "project", clientId: clientA, status: "completed" };
    const tx = {
      select: () => ({
        from: () => ({ where: () => ({ for: async () => [{ status }] }) }),
      }),
      update: () => ({
        set: () => ({ where: () => ({ returning: async () => [updated] }) }),
      }),
    };
    let committed = false;
    mocks.withRLS.mockImplementation(
      async (_ctx, run: (scope: typeof tx) => unknown) => {
        const result = await run(tx);
        committed = true;
        return result;
      },
    );
    mocks.completedSurvey.mockImplementation(() => {
      expect(committed).toBe(true);
    });

    const actor = { ...session, role: "owner" };
    await expect(
      updateProject(actor, updated.id, { status: "completed" }),
    ).resolves.toEqual(updated);
    if (shouldSend) {
      expect(mocks.completedSurvey).toHaveBeenCalledExactlyOnceWith(
        actor,
        updated.id,
      );
    } else {
      expect(mocks.completedSurvey).not.toHaveBeenCalled();
    }
  },
);
