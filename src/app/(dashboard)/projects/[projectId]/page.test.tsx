import { expect, it, vi } from "vitest";
import ProjectPage from "./page";

const { activity, project, redirect } = vi.hoisted(() => ({
  activity: vi.fn(),
  project: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("next/navigation", () => ({ redirect, notFound: vi.fn() }));
vi.mock("@/lib/trpc/init", () => ({
  createTRPCContext: async () => ({
    userId: "client",
    orgId: "workspace",
    role: "client",
  }),
}));
vi.mock("@/features/projects/server/cache", () => ({
  getCachedProject: project,
  getCachedMilestones: vi.fn(),
  getCachedMembers: vi.fn(),
  getProjectActivity: activity,
  getProjectAssets: vi.fn(),
  getProjectInvoices: vi.fn(),
}));
vi.mock("@/features/projects/project-detail/ProjectDetailPage", () => ({
  ProjectDetailPage: () => null,
}));

it("redirects a client request before loading private activity for the dashboard project response", async () => {
  const redirected = new Error("redirect to portal");
  redirect.mockImplementation(() => {
    throw redirected;
  });
  activity.mockResolvedValue([
    { metadata: { contractTitle: "Private terms" } },
  ]);

  await expect(
    ProjectPage({ params: Promise.resolve({ projectId: "project" }) }),
  ).rejects.toBe(redirected);
  expect(redirect).toHaveBeenCalledWith("/portal/projects/project");
  expect(project).not.toHaveBeenCalled();
  expect(activity).not.toHaveBeenCalled();
});
