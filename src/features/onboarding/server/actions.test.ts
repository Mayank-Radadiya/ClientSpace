import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { onboardClientAction } from "./actions";

const mocks = vi.hoisted(() => ({
  saveClient: vi.fn(),
  sendInvite: vi.fn(),
  redirect: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/supabase/admin", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "owner" } } }) },
  }),
}));
vi.mock("./queries", () => ({
  getUserExistingMembership: async () => ({ orgId: "workspace" }),
}));
vi.mock("./mutations", () => ({ createClientInDb: mocks.saveClient }));
vi.mock("@/emails/send", () => ({ sendClientInviteEmail: mocks.sendInvite }));

function addClient() {
  const form = new FormData();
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
