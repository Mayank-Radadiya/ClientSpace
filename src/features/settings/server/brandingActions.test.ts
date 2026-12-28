import { beforeEach, expect, it, vi } from "vitest";
import { uploadLogoAction } from "./brandingActions";

const mocks = vi.hoisted(() => ({ transaction: vi.fn(), cleanup: vi.fn() }));

vi.mock("@/lib/auth/session", () => ({
  getSessionContext: async () => ({
    orgId: "org",
    userId: "admin",
    role: "admin",
  }),
}));
vi.mock("@/db/createDrizzleClient", () => ({
  withSystemRLS: mocks.transaction,
}));
vi.mock("@/features/files/server/storage-cleanup", () => ({
  cleanupOrgAsset: mocks.cleanup,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    storage: {
      from: () => ({
        upload: async () => ({ error: null }),
        getPublicUrl: (path: string) => ({
          data: {
            publicUrl: `https://files.test/storage/v1/object/public/org-assets/${path}`,
          },
        }),
      }),
    },
  }),
}));

beforeEach(() => vi.resetAllMocks());

it("cleans up only the previous logo after the replacement commits", async () => {
  const previous =
    "https://files.test/storage/v1/object/public/org-assets/org/logo-old.png";
  mocks.transaction.mockResolvedValue(previous);
  const form = new FormData();
  form.set("file", new File(["new logo"], "brand.png", { type: "image/png" }));
  const result = await uploadLogoAction(form);

  expect(result).toMatchObject({
    success: true,
    url: expect.stringContaining("/org/logo-"),
  });
  expect(mocks.cleanup).toHaveBeenCalledExactlyOnceWith(previous, "org/");
  expect(mocks.transaction).toHaveBeenCalledBefore(mocks.cleanup);
});
