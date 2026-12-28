import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getSessionContext } from "@/lib/auth/session";
import { uploadAvatarAction } from "./profileActions";

const { upload, replace, cleanup } = vi.hoisted(() => ({
  upload: vi.fn(),
  replace: vi.fn(),
  cleanup: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({ getSessionContext: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    storage: {
      from: () => ({
        upload,
        getPublicUrl: (path: string) => ({
          data: {
            publicUrl: `https://files.test/storage/v1/object/public/org-assets/${path}`,
          },
        }),
      }),
    },
  }),
}));

vi.mock("@/db/createDrizzleClient", () => ({ withRLS: replace }));
vi.mock("@/features/files/server/storage-cleanup", () => ({
  cleanupOrgAsset: cleanup,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

function avatarForm(type = "image/png") {
  const form = new FormData();
  form.set("file", new File(["avatar"], "avatar.png", { type }));
  return form;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getSessionContext).mockResolvedValue({
    orgId: "org",
    userId: "owner",
    role: "owner",
    availableOrgs: [],
  });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => vi.restoreAllMocks());

it("returns a safe error when storage reports a failed avatar upload", async () => {
  upload.mockResolvedValueOnce({
    data: null,
    error: {
      name: "StorageApiError",
      message: "Storage credentials rejected for secret_param",
      status: 403,
      statusCode: "403",
    },
  });

  await expect(uploadAvatarAction(avatarForm())).resolves.toEqual({
    success: false,
    error: "Failed to upload avatar. Please try again.",
  });
});

it("returns a safe error when storage throws during avatar upload", async () => {
  upload.mockRejectedValueOnce(
    new Error("Storage connection failed for secret_param"),
  );

  await expect(uploadAvatarAction(avatarForm())).resolves.toEqual({
    success: false,
    error: "Failed to upload avatar. Please try again.",
  });
});

it("preserves avatar file type guidance", async () => {
  await expect(uploadAvatarAction(avatarForm("text/plain"))).resolves.toEqual({
    success: false,
    error: "Unsupported file type. Allowed: image/jpeg, image/png, image/webp",
  });
});

it("cleans up the uploaded avatar if its database attachment fails", async () => {
  upload.mockResolvedValue({ error: null });
  replace.mockRejectedValue(new Error("database unavailable"));
  await expect(uploadAvatarAction(avatarForm())).resolves.toEqual({
    success: false,
    error: "Failed to save avatar image in profile.",
  });
  expect(cleanup).toHaveBeenCalledExactlyOnceWith(
    expect.stringMatching(
      /^https:\/\/files.test\/storage\/v1\/object\/public\/org-assets\/avatars\/owner\/avatar-.*\.png$/,
    ),
    "avatars/owner/",
  );
});
