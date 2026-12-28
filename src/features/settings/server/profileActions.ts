"use server";

import { z } from "zod";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { withRLS } from "@/db/createDrizzleClient";
import { users } from "@/db/schema";
import { cleanupOrgAsset } from "@/features/files/server/storage-cleanup";
import { getSessionContext } from "@/lib/auth/session";

const MAX_FILE_SIZE = 3 * 1024 * 1024; // 3MB limit for avatars
const AVATAR_EXTENSIONS = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
} as const;
const BUCKET = "org-assets";

const updateProfileSchema = z.object({
  name: z.string().min(1, "Name is required").max(100),
  phone: z.string().max(30).nullable().optional(),
});

/** Update contact details for the current account. */
export async function updateProfileAction(formData: FormData) {
  const ctx = await getSessionContext();
  if (!ctx) return { success: false, error: "Unauthorized" };

  const raw = {
    name: formData.get("name") as string,
    phone: formData.get("phone") as string | null,
  };

  const parsed = updateProfileSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message };
  }

  const { name, phone } = parsed.data;

  try {
    await withRLS(ctx, async (tx) => {
      await tx
        .update(users)
        .set({
          name,
          phone: phone || null,
        })
        .where(eq(users.id, ctx.userId));
    });

    revalidatePath("/settings/profile");
    return { success: true };
  } catch {
    console.error("[updateProfileAction] Failed to update profile");
    return { success: false, error: "Failed to update profile details." };
  }
}

async function replaceAvatar(
  ctx: NonNullable<Awaited<ReturnType<typeof getSessionContext>>>,
  nextUrl: string | null,
) {
  return withRLS(ctx, async (tx) => {
    const [previous] = await tx
      .select({ url: users.avatarUrl })
      .from(users)
      .where(eq(users.id, ctx.userId))
      .for("update");
    if (!previous) throw new Error("Account not found.");
    const [updated] = await tx
      .update(users)
      .set({ avatarUrl: nextUrl })
      .where(eq(users.id, ctx.userId))
      .returning({ id: users.id });
    if (!updated) throw new Error("Could not save avatar.");
    return previous.url;
  });
}

/** Store a new avatar and detach the prior object after the profile update commits. */
export async function uploadAvatarAction(formData: FormData) {
  const ctx = await getSessionContext();
  if (!ctx) return { success: false, error: "Unauthorized" };
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { success: false, error: "No file provided." };
  }
  if (file.size > MAX_FILE_SIZE) {
    return { success: false, error: "Avatar file must be 3MB or less." };
  }
  const ext = Object.hasOwn(AVATAR_EXTENSIONS, file.type)
    ? AVATAR_EXTENSIONS[file.type as keyof typeof AVATAR_EXTENSIONS]
    : null;
  if (!ext) {
    return {
      success: false,
      error:
        "Unsupported file type. Allowed: image/jpeg, image/png, image/webp",
    };
  }

  const prefix = `avatars/${ctx.userId}/`;
  const storagePath = `${prefix}avatar-${randomUUID()}.${ext}`;
  let publicUrl: string | null = null;
  try {
    const bucket = (await createClient()).storage.from(BUCKET);
    publicUrl = bucket.getPublicUrl(storagePath).data.publicUrl;
    const { error } = await bucket.upload(
      storagePath,
      await file.arrayBuffer(),
      {
        contentType: file.type,
        upsert: false,
      },
    );
    if (error) throw error;
  } catch {
    await cleanupOrgAsset(publicUrl, prefix);
    return {
      success: false,
      error: "Failed to upload avatar. Please try again.",
    };
  }

  let previous: string | null;
  try {
    previous = await replaceAvatar(ctx, publicUrl);
  } catch {
    await cleanupOrgAsset(publicUrl, prefix);
    return { success: false, error: "Failed to save avatar image in profile." };
  }

  await cleanupOrgAsset(previous, prefix);
  revalidatePath("/settings/profile");
  return { success: true, url: publicUrl };
}

/** Clear the current account's avatar and clean up the detached object. */
export async function removeAvatarAction() {
  const ctx = await getSessionContext();
  if (!ctx) return { success: false, error: "Unauthorized" };

  let previous: string | null;
  try {
    previous = await replaceAvatar(ctx, null);
  } catch {
    return { success: false, error: "Failed to remove avatar image." };
  }
  await cleanupOrgAsset(previous, `avatars/${ctx.userId}/`);
  revalidatePath("/settings/profile");
  return { success: true };
}
