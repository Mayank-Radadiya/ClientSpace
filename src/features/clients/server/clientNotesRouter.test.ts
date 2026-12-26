import { expect, it, vi } from "vitest";
import { clientNotesRouter } from "./clientNotesRouter";
import { users } from "@/db/schema";

const { withRLS } = vi.hoisted(() => ({ withRLS: vi.fn() }));
vi.mock("@/db/createDrizzleClient", () => ({ withRLS }));
vi.mock("@/lib/trpc/init", async () => {
  const { initTRPC } = await import("@trpc/server");
  const trpc = initTRPC
    .context<import("@/lib/trpc/init").TRPCContext>()
    .create();
  return {
    createTRPCRouter: trpc.router,
    protectedProcedure: trpc.procedure,
  };
});

it("keeps notes with missing author profiles and retains visible author names", async () => {
  const clientId = "11111111-1111-4111-8111-111111111111";
  const caller = clientNotesRouter.createCaller({
    orgId: "workspace",
    userId: "member",
    role: "member",
    availableOrgs: [],
  });
  const date = new Date("2026-01-01T00:00:00Z");
  const leftJoin = vi.fn().mockReturnValue({
    where: () => ({
      orderBy: () => ({
        limit: async () => [
          {
            id: "colleague-note",
            authorName: null,
            createdAt: date,
            updatedAt: date,
          },
          {
            id: "own-note",
            authorName: "Avery",
            createdAt: date,
            updatedAt: date,
          },
        ],
      }),
    }),
  });
  withRLS.mockImplementation((_context, run) =>
    run({ select: () => ({ from: () => ({ leftJoin }) }) }),
  );

  await expect(caller.list({ clientId })).resolves.toMatchObject({
    items: [
      { id: "colleague-note", authorName: "Team member" },
      { id: "own-note", authorName: "Avery" },
    ],
  });
  expect(leftJoin).toHaveBeenCalledWith(users, expect.anything());
});
