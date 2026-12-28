import { beforeEach, expect, it, vi } from "vitest";
import { updatePasswordAction } from "./actions";

const mocks = vi.hoisted(() => ({
  updateUser: vi.fn(),
  invalidateUserCache: vi.fn(),
  logAuthEvent: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`Redirect to ${url}`);
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getSession: async () => ({
        data: { session: { access_token: "test-access-token" } },
      }),
      updateUser: mocks.updateUser,
    },
  }),
}));
vi.mock("@/lib/trpc/init", () => ({}));
vi.mock("@/lib/rateLimit", () => ({}));
vi.mock("@/lib/redis", () => ({}));
vi.mock("@/lib/auth/invalidateUserCache", () => ({
  invalidateUserCache: mocks.invalidateUserCache,
}));
vi.mock("@/lib/authAudit", () => ({ logAuthEvent: mocks.logAuthEvent }));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.updateUser.mockResolvedValue({ error: null });
});

const password = "New-password123!";

function update(confirmation: string) {
  const data = new FormData();
  data.set("password", password);
  data.set("confirmPassword", confirmation);
  return updatePasswordAction({}, data);
}

it("returns confirmed success to the form after saving and invalidating the session cache", async () => {
  await expect(update(password)).resolves.toEqual({ success: true });
  expect(mocks.updateUser).toHaveBeenCalledExactlyOnceWith({ password });
  expect(mocks.invalidateUserCache).toHaveBeenCalledExactlyOnceWith(
    "test-access-token",
  );
  expect(mocks.logAuthEvent).toHaveBeenCalledWith(
    expect.objectContaining({ metadata: { success: true } }),
  );
});

it("keeps field validation when the passwords do not match", async () => {
  await expect(update("different-password")).resolves.toMatchObject({
    fieldErrors: { confirmPassword: expect.any(Array) },
  });
  expect(mocks.updateUser).not.toHaveBeenCalled();
});
