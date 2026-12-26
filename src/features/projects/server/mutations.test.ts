import { beforeEach, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";

const mocks = vi.hoisted(() => ({
  withRLS: vi.fn(),
  findClient: vi.fn(),
  insert: vi.fn(),
  revalidate: vi.fn(),
}));
vi.mock("@/db/createDrizzleClient", () => ({ withRLS: mocks.withRLS }));
vi.mock("./cache", () => ({ revalidateProjectCache: mocks.revalidate }));

import { createProject } from "./mutations";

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
    values: vi
      .fn()
      .mockReturnValue({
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
