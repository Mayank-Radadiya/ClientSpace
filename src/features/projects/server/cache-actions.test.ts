import { beforeEach, expect, it, vi } from "vitest";
import { revalidateTagAction } from "@/lib/actions";
import {
  revalidateAssetApproval,
  revalidateFiles,
  revalidateMilestones,
  revalidateProjectNotes,
} from "./actions";

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  tag: vi.fn(),
  findProject: vi.fn(),
  findMembership: vi.fn(),
  findAsset: vi.fn(),
  findInvoice: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidateTag: mocks.tag }));
vi.mock("@/lib/auth/session", () => ({ getSessionContext: mocks.session }));
vi.mock("@/db/createDrizzleClient", () => ({
  withRLS: async (_ctx: unknown, callback: (tx: unknown) => unknown) =>
    callback({
      query: {
        projects: { findFirst: mocks.findProject },
        orgMemberships: { findFirst: mocks.findMembership },
        assets: { findFirst: mocks.findAsset },
        invoices: { findFirst: mocks.findInvoice },
      },
    }),
}));
vi.mock("@/features/projects/server/mutations", () => ({}));
vi.mock("@/trpc/project-updates", () => ({}));

const org = "10000000-0000-4000-8000-000000000001";
const otherOrg = "10000000-0000-4000-8000-000000000002";
const project = "10000000-0000-4000-8000-000000000003";
const asset = "10000000-0000-4000-8000-000000000004";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.session.mockResolvedValue({
    orgId: org,
    userId: "actor",
    role: "member",
  });
  mocks.findProject.mockResolvedValue({ id: project });
  mocks.findAsset.mockResolvedValue({ id: asset });
});

it.each([
  ["missing session", null, `org-${org}-files`],
  ["cross-org", { orgId: org, userId: "actor" }, `org-${otherOrg}-files`],
  ["unrecognized", { orgId: org, userId: "actor" }, `org-${org}-unlisted`],
  ["invalid ID", { orgId: org, userId: "actor" }, `org-${org}-project-invalid`],
])("rejects a generic tag with %s", async (_label, session, tag) => {
  mocks.session.mockResolvedValue(session);
  await expect(revalidateTagAction(tag)).resolves.toMatchObject({
    success: false,
  });
  expect(mocks.tag).not.toHaveBeenCalled();
});

it.each(["project", "asset", "invoice"])(
  "rejects a %s tag without an accessible row",
  async (type) => {
    mocks.findProject.mockResolvedValue(undefined);
    mocks.findAsset.mockResolvedValue(undefined);
    const tag = `org-${org}-${type}-${project}`;
    await expect(revalidateTagAction(tag)).resolves.toMatchObject({
      success: false,
    });
    expect(mocks.tag).not.toHaveBeenCalled();
  },
);

it("accepts an allowed tag for a visible project", async () => {
  const tag = `org-${org}-project-${project}`;
  await expect(revalidateTagAction(tag)).resolves.toEqual({ success: true });
  expect(mocks.tag).toHaveBeenCalledWith(tag, "max");
});

it.each([
  revalidateMilestones,
  revalidateFiles,
  revalidateProjectNotes,
  (id: string) => revalidateAssetApproval(asset, id),
])("guards a project cache action", async (action) => {
  mocks.session.mockResolvedValueOnce(null);
  await action(project);
  await action("invalid");
  expect(mocks.findProject).not.toHaveBeenCalled();
  mocks.findProject.mockResolvedValue(undefined);
  await action(project);
  expect(mocks.tag).not.toHaveBeenCalled();
});

it("scopes project and asset cache invalidation to the session organization", async () => {
  await revalidateMilestones(project);
  await revalidateAssetApproval(asset, project);
  expect(mocks.tag).toHaveBeenCalledWith(
    `milestones-${org}-${project}`,
    expect.anything(),
  );
  expect(mocks.tag).toHaveBeenCalledWith(`org-${org}-asset-${asset}`, "max");
});

it("rejects asset approval cache updates for an asset outside the project", async () => {
  mocks.findAsset.mockResolvedValue(undefined);
  await revalidateAssetApproval(asset, project);
  expect(mocks.tag).not.toHaveBeenCalled();
});

it("revalidates collection tags only with current organization membership", async () => {
  const tag = `org-${org}-projects`;
  await expect(revalidateTagAction(tag)).resolves.toMatchObject({
    success: false,
  });
  expect(mocks.tag).not.toHaveBeenCalled();
  mocks.findMembership.mockResolvedValue({ role: "member" });
  await expect(revalidateTagAction(tag)).resolves.toEqual({ success: true });
  expect(mocks.tag).toHaveBeenCalledWith(tag, "max");
});
