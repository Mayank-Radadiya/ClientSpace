import { TRPCError } from "@trpc/server";
import { beforeEach, expect, it, vi } from "vitest";
import { createProjectAction, updateProjectAction } from "./actions";
import {
  ProjectChecklistReassignmentConflict,
  ProjectQuotaExceeded,
  ProjectStatusForbidden,
} from "./mutations";

const { withRLS } = vi.hoisted(() => ({ withRLS: vi.fn() }));
vi.mock("@/db/createDrizzleClient", () => ({ withRLS }));
vi.mock("./cache", () => ({ revalidateProjectCache: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({
  getSessionContext: async () => ({
    orgId: "workspace",
    userId: "user",
    role: "owner",
  }),
}));
vi.mock("@/features/csat/server/send-survey", () => ({
  sendSurveyForProject: vi.fn(),
}));

const projectId = "00000000-0000-4000-8000-000000000001";
const clientId = "00000000-0000-4000-8000-000000000002";

function projectForm() {
  const form = new FormData();
  form.set("name", "Website");
  form.set("description", "Redesign");
  form.set("clientId", clientId);
  form.set("deadline", new Date(Date.now() + 86_400_000).toISOString());
  return form;
}

beforeEach(() => {
  withRLS.mockReset();
});

it.each([
  new Error("database driver details"),
  new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "private details" }),
  null,
])(
  "returns a generic message when creating a project fails unexpectedly (%s)",
  async (failure) => {
    withRLS.mockRejectedValue(failure);
    await expect(createProjectAction({}, projectForm())).resolves.toEqual({
      error: "Failed to create project.",
    });
  },
);

it.each([
  new Error("database driver details"),
  new TRPCError({ code: "FORBIDDEN", message: "private details" }),
  null,
])(
  "returns a generic message when updating a project fails unexpectedly (%s)",
  async (failure) => {
    withRLS.mockRejectedValue(failure);
    await expect(
      updateProjectAction(projectId, {}, projectForm()),
    ).resolves.toEqual({
      error: "Failed to update project.",
    });
  },
);

it("preserves the actionable project quota error", async () => {
  withRLS.mockRejectedValue(new ProjectQuotaExceeded());
  await expect(createProjectAction({}, projectForm())).resolves.toEqual({
    error: "This workspace has reached its project limit.",
  });
});

it.each([
  [
    new ProjectChecklistReassignmentConflict(),
    "Handle this project's onboarding checklist before changing its client.",
  ],
  [
    new ProjectStatusForbidden(),
    "Only owners and admins can complete, archive, or restore projects.",
  ],
])("preserves the actionable update error %s", async (failure, message) => {
  withRLS.mockRejectedValue(failure);
  await expect(
    updateProjectAction(projectId, {}, projectForm()),
  ).resolves.toEqual({
    error: message,
  });
});

it("writes explicit clears and leaves omitted project fields alone", async () => {
  const set = vi.fn().mockReturnValue({
    where: () => ({ returning: async () => [{ id: projectId }] }),
  });
  const tx = {
    select: () => ({
      from: () => ({
        where: () => ({
          for: async () => [
            { startDate: "2027-01-01", deadline: "2027-02-01" },
          ],
        }),
      }),
    }),
    update: () => ({ set }),
  };
  withRLS.mockImplementation((_ctx, run: (scope: typeof tx) => unknown) =>
    run(tx),
  );
  const form = new FormData();
  for (const field of ["startDate", "budget", "tags"]) form.set(field, "");
  await expect(updateProjectAction(projectId, {}, form)).resolves.toEqual({
    success: true,
  });
  expect(set).toHaveBeenCalledExactlyOnceWith({
    startDate: null,
    budget: null,
    tags: [],
    updatedAt: expect.any(Date),
  });
});

it("reports a date error when only the deadline changes", async () => {
  const update = vi.fn();
  const tx = {
    select: () => ({
      from: () => ({
        where: () => ({
          for: async () => [
            { startDate: "2027-02-01", deadline: "2027-03-01" },
          ],
        }),
      }),
    }),
    update,
  };
  withRLS.mockImplementation((_ctx, run: (scope: typeof tx) => unknown) =>
    run(tx),
  );
  const form = new FormData();
  form.set("deadline", "2027-01-01");
  await expect(updateProjectAction(projectId, {}, form)).resolves.toEqual({
    fieldErrors: { deadline: ["Deadline must be on or after the start date"] },
  });
  expect(update).not.toHaveBeenCalled();
});
