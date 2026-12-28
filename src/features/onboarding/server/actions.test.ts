import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createOrganizationAction, onboardClientAction } from "./actions";

const mocks = vi.hoisted(() => ({
  saveClient: vi.fn(),
  saveOrganization: vi.fn(),
  updateUserById: vi.fn(),
  setCookie: vi.fn(),
  memberships: vi.fn(),
  getActiveOrgId: vi.fn(),
  sendFirstClientAdded: vi.fn(),
  sendInvite: vi.fn(),
  redirect: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ set: mocks.setCookie }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    auth: { admin: { updateUserById: mocks.updateUserById } },
  }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => ({
        data: { user: { id: "owner", email: "owner@example.test" } },
      }),
    },
  }),
}));
vi.mock("@/lib/auth/getOrgMemberships", () => ({
  getOrgMemberships: mocks.memberships,
}));
vi.mock("@/lib/auth/orgSwitcher", () => ({
  getActiveOrgId: mocks.getActiveOrgId,
}));
vi.mock("./mutations", () => ({
  createClientInDb: mocks.saveClient,
  createOrganizationInDb: mocks.saveOrganization,
}));
vi.mock("@/emails/send", () => ({
  sendClientInviteEmail: mocks.sendInvite,
  sendFirstClientAddedEmail: mocks.sendFirstClientAdded,
}));

const orgA = "10000000-0000-4000-8000-000000000001";
const orgB = "10000000-0000-4000-8000-000000000002";

function addClient(orgId = orgB) {
  const form = new FormData();
  form.set("orgId", orgId);
  form.set("companyName", "Acme");
  form.set("contactName", "Avery");
  form.set("email", "avery@example.test");
  return onboardClientAction({}, form);
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://example.test");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  mocks.getActiveOrgId.mockResolvedValue(orgB);
  mocks.memberships.mockResolvedValue([
    { orgId: orgA, role: "owner", organization: { name: "Workspace A" } },
    { orgId: orgB, role: "owner", organization: { name: "Workspace B" } },
  ]);
  mocks.saveClient.mockResolvedValue({
    isFirstClient: false,
    orgName: "Workspace",
  });
  mocks.redirect.mockImplementation(() => {
    throw new Error("redirect");
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

it("warns when an address previously bounced after saving the client", async () => {
  mocks.sendInvite.mockResolvedValue("suppressed_bounce");

  await expect(addClient()).resolves.toEqual({
    warning: expect.stringMatching(
      /client was added.*address previously bounced/i,
    ),
  });
  expect(mocks.saveClient).toHaveBeenCalledOnce();
  expect(mocks.revalidatePath).toHaveBeenCalledWith("/dashboard");
  expect(mocks.redirect).not.toHaveBeenCalled();
});

it.each(["provider failure", "missing app URL"])(
  "reports that the client was saved and delivery failed on %s",
  async (failure) => {
    if (failure === "missing app URL") vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    mocks.sendInvite.mockRejectedValue(new Error("Delivery failed"));

    await expect(addClient()).resolves.toEqual({
      warning:
        "The client was added, but we couldn’t send the invitation email.",
    });
    expect(mocks.saveClient).toHaveBeenCalledOnce();
    expect(mocks.redirect).not.toHaveBeenCalled();
  },
);

it("continues directly to the dashboard when delivery succeeds", async () => {
  mocks.sendInvite.mockResolvedValue("sent");

  await expect(addClient()).rejects.toThrow("redirect");
  expect(mocks.redirect).toHaveBeenCalledExactlyOnceWith("/dashboard");
});

it("saves and sends all onboarding material for active workspace B when A is listed first", async () => {
  mocks.saveClient.mockResolvedValue({
    isFirstClient: true,
    orgName: "Workspace B",
  });
  mocks.sendInvite.mockResolvedValue("sent");

  await expect(addClient()).rejects.toThrow("redirect");
  expect(mocks.memberships).toHaveBeenCalledExactlyOnceWith("owner");
  expect(mocks.saveClient).toHaveBeenCalledExactlyOnceWith(
    "owner",
    orgB,
    { companyName: "Acme", contactName: "Avery", email: "avery@example.test" },
    { tokenHash: expect.any(String), expiresAt: expect.any(Date) },
  );
  expect(mocks.sendInvite).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      orgId: orgB,
      inviterName: "Workspace B",
      to: "avery@example.test",
    }),
  );
  expect(mocks.sendFirstClientAdded).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ orgId: orgB }),
  );
});

it("returns a distinct retryable error when reading memberships fails", async () => {
  mocks.memberships.mockRejectedValue(new Error("Database unavailable"));
  await expect(addClient()).resolves.toEqual({
    error: "We couldn’t load your workspace. Please try again.",
  });
  expect(mocks.saveClient).not.toHaveBeenCalled();
  expect(mocks.sendInvite).not.toHaveBeenCalled();

  mocks.memberships.mockResolvedValue([]);
  await expect(addClient()).resolves.toEqual({
    error: "No organization found for this account.",
  });
  expect(mocks.saveClient).not.toHaveBeenCalled();
});

it("does not save when the active workspace changed since opening the form", async () => {
  await expect(addClient(orgA)).resolves.toEqual({
    error: "Your selected workspace changed. Refresh this page and try again.",
  });
  expect(mocks.saveClient).not.toHaveBeenCalled();
});

it("requires a management role in the selected workspace", async () => {
  mocks.memberships.mockResolvedValue([
    { orgId: orgA, role: "owner", organization: { name: "Workspace A" } },
    { orgId: orgB, role: "member" },
  ]);
  await expect(addClient()).resolves.toEqual({
    error: "You don’t have access to add clients to the selected workspace.",
  });
  expect(mocks.saveClient).not.toHaveBeenCalled();
});

it.each(["freelancer", "agency"])(
  "carries the created workspace into the next step and saves the %s choice",
  async (type) => {
    mocks.saveOrganization.mockResolvedValue({ id: orgB, slug: "workspace-b" });
    const data = new FormData();
    data.set("name", "Workspace B");
    data.set("type", type);

    await expect(createOrganizationAction({}, data)).rejects.toThrow(
      "redirect",
    );
    expect(mocks.updateUserById).toHaveBeenCalledExactlyOnceWith("owner", {
      app_metadata: { org_type: type },
    });
    expect(mocks.redirect).toHaveBeenCalledExactlyOnceWith(
      `/onboarding/add-client?orgId=${orgB}`,
    );
  },
);
