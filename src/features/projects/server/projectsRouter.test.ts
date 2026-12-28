import { expect, it, vi } from "vitest";
import { addProjectMember } from "./mutations";
import { projectsRouter } from "./projectsRouter";

vi.mock("@/lib/trpc/init", async () => {
  const { initTRPC } = await import("@trpc/server");
  const trpc = initTRPC
    .context<import("@/lib/trpc/init").TRPCContext>()
    .create();
  return {
    createTRPCRouter: trpc.router,
    protectedProcedure: trpc.procedure,
    rateLimitedProcedure: trpc.procedure,
  };
});

vi.mock("./mutations", () => ({
  addProjectMember: vi.fn(),
}));

const caller = projectsRouter.createCaller({
  orgId: "workspace",
  userId: "owner",
  role: "owner",
  availableOrgs: [],
});
const invite = {
  projectId: "10000000-0000-4000-8000-000000000001",
  email: "member@example.com",
};

it("logs internal invite errors and returns a safe project member error", async () => {
  const internalError = new Error("Internal database connection detail");
  vi.mocked(addProjectMember).mockRejectedValueOnce(internalError);
  const log = vi.spyOn(console, "error").mockImplementation(() => {});

  try {
    await expect(caller.inviteMember(invite)).rejects.toMatchObject({
      code: "INTERNAL_SERVER_ERROR",
      message: "Failed to add member to project.",
    });
    expect(log).toHaveBeenCalledWith(expect.any(String), internalError);
  } finally {
    log.mockRestore();
  }
});

it("keeps the actionable message when the member already belongs to the project", async () => {
  vi.mocked(addProjectMember).mockRejectedValueOnce(
    new Error("That person is already a member of this project."),
  );

  await expect(caller.inviteMember(invite)).rejects.toMatchObject({
    code: "BAD_REQUEST",
    message: "That person is already a member of this project.",
  });
});
