import { expect, it, vi } from "vitest";
import { createCommentAction } from "./actions";

const mocks = vi.hoisted(() => ({
  withRLS: vi.fn(),
  withSystemRLS: vi.fn(),
  dispatch: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({
  getSessionContext: async () => ({
    userId: "author",
    orgId: "org",
    role: "owner",
  }),
}));
vi.mock("@/db/createDrizzleClient", () => ({
  withRLS: mocks.withRLS,
  withSystemRLS: mocks.withSystemRLS,
}));
vi.mock("@/inngest/notifications/server", () => ({
  dispatchNotification: mocks.dispatch,
}));

it("resolves and notifies mentions after the comment transaction releases its connection", async () => {
  const assetId = "10000000-0000-4000-8000-000000000001";
  const activity = { values: vi.fn() };
  let transactionOpen = false;
  let committed = false;
  mocks.withRLS.mockImplementation(async (_ctx, operation) => {
    transactionOpen = true;
    const result = await operation({
      query: {
        assets: {
          findFirst: async () => ({
            id: assetId,
            projectId: "project",
            name: "Design",
            orgId: "org",
          }),
        },
        projects: {
          findFirst: async () => ({
            id: "project",
            name: "Site",
            orgId: "org",
            clientId: null,
          }),
        },
        users: {
          findFirst: async () => ({
            name: "Author",
            email: "author@example.test",
          }),
        },
      },
      insert: () => ({
        values: (data: object) => {
          activity.values(data);
          return { returning: async () => [{ id: "saved-comment" }] };
        },
      }),
    });
    transactionOpen = false;
    committed = true;
    return result;
  });
  mocks.withSystemRLS.mockImplementation(async (operation) => {
    if (transactionOpen || !committed)
      throw new Error("Last pool connection is busy");
    return operation({
      select: () => ({
        from: () => ({
          innerJoin: () => ({
            leftJoin: () => ({
              leftJoin: () => ({ where: async () => [{ id: "mentioned" }] }),
            }),
          }),
        }),
      }),
    });
  });
  mocks.dispatch.mockImplementation(async () => {
    if (!committed) throw new Error("Comment is not committed");
  });

  await expect(
    createCommentAction({ assetId, body: "@Colleague" }),
  ).resolves.toMatchObject({ success: true });
  expect(mocks.dispatch).toHaveBeenCalledWith(
    expect.objectContaining({ recipientUserId: "mentioned" }),
  );
});
