import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getSessionContext } from "@/lib/auth/session";
import { uploadAvatarAction } from "./profileActions";

const { upload } = vi.hoisted(() => ({ upload: vi.fn() }));

vi.mock("@/lib/auth/session", () => ({ getSessionContext: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ storage: { from: () => ({ upload }) } }),
}));

function avatarForm(type = "image/png") {
  const form = new FormData();
  form.set("file", new File(["avatar"], "avatar.png", { type }));
  return form;
}

beforeEach(() => {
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
