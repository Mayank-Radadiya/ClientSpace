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
  sendSurveyForProject: mocks.completedSurvey,
}));

import { createProject } from "./mutations";
import { updateProjectWithSurvey } from "@/trpc/project-updates";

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
    execute: vi.fn().mockResolvedValue(undefined),
    select: () => ({
      from: () => ({ innerJoin: () => ({ where: async () => [] }) }),
    }),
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
    let committedAtDelivery = false;
    mocks.withRLS.mockImplementation(
      async (_ctx, run: (scope: typeof tx) => unknown) => {
        const result = await run(tx);
        committed = true;
        return result;
      },
    );
    mocks.completedSurvey.mockImplementation(() => {
      committedAtDelivery = committed;
    });

    const actor = { ...session, role: "owner" };
    await expect(
      updateProjectWithSurvey(actor, updated.id, { status: "completed" }),
    ).resolves.toEqual({ updatedProject: updated, completed: shouldSend });
    if (shouldSend) {
      expect(committedAtDelivery).toBe(true);
      expect(mocks.completedSurvey).toHaveBeenCalledExactlyOnceWith(
        actor,
        updated.id,
        "completion",
      );
    } else {
      expect(mocks.completedSurvey).not.toHaveBeenCalled();
    }
  },
);

it("keeps project completion successful when survey delivery rejects after commit", async () => {
  const updated = { id: "project", clientId: clientA, status: "completed" };
  let committed = false;
  let committedAtDelivery = false;
  const tx = {
    select: () => ({
      from: () => ({
        where: () => ({ for: async () => [{ status: "in_progress" }] }),
      }),
    }),
    update: () => ({
      set: () => ({ where: () => ({ returning: async () => [updated] }) }),
    }),
  };
  mocks.withRLS.mockImplementation(
    async (_ctx, run: (scope: typeof tx) => unknown) => {
      const result = await run(tx);
      committed = true;
      return result;
    },
  );
  mocks.completedSurvey.mockImplementation(async () => {
    committedAtDelivery = committed;
    throw new Error("Mocked Resend rejection");
  });

  const actor = { ...session, role: "owner" };
  await expect(
    updateProjectWithSurvey(actor, updated.id, { status: "completed" }),
  ).resolves.toEqual({
    updatedProject: updated,
    completed: true,
  });
  expect(committed).toBe(true);
  expect(committedAtDelivery).toBe(true);
  expect(mocks.completedSurvey).toHaveBeenCalledOnce();
});

it("locks the current dates and rejects a partial write before the stored start date", async () => {
  const lock = vi
    .fn()
    .mockResolvedValue([{ startDate: "2027-02-01", deadline: "2027-03-01" }]);
  const update = vi.fn();
  const tx = {
    select: () => ({ from: () => ({ where: () => ({ for: lock }) }) }),
    update,
  };
  mocks.withRLS.mockImplementation((_ctx, run: (scope: typeof tx) => unknown) =>
    run(tx),
  );
  await expect(
    updateProjectWithSurvey({ ...session, role: "owner" }, "project", {
      deadline: new Date("2027-01-01"),
    }),
  ).rejects.toMatchObject({
    code: "BAD_REQUEST",
    message: "Deadline must be on or after the start date",
  });
  expect(lock).toHaveBeenCalledExactlyOnceWith("update");
  expect(update).not.toHaveBeenCalled();
});
