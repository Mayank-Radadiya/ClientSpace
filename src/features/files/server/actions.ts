"use server";

import { z } from "zod";
import { revalidateTag } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSessionContext } from "@/lib/auth/session";
import { withRLS } from "@/db/createDrizzleClient";
import {
  checkSharedRateLimit,
  RateLimitUnavailableError,
  RATE_LIMIT_UNAVAILABLE,
} from "@/lib/rate-limit-availability";
import { getMutationRateLimiter } from "@/lib/redis";
import {
  createUploadKey,
  UploadValidationError,
} from "@/lib/storage/upload-keys";
import { uploadRequestSchema, createFileVersionSchema } from "../schemas";
import type { ActionState } from "../schemas";
import {
  authorizeUpload,
  createFileVersionInDb,
  deleteAsset,
  getUploadKeySecret,
} from "./mutations";

/** Authorize an upload and issue a signed URL for a canonical object key. */
export async function getUploadToken(input: unknown): Promise<ActionState> {
  const ctx = await getSessionContext();
  if (!ctx) return { error: "You must be logged in to upload files." };

  const parsed = uploadRequestSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const request = parsed.data;
  try {
    const success = await checkSharedRateLimit(
      getMutationRateLimiter,
      ctx.userId,
    );
    if (!success)
      return { error: "Too many upload attempts. Try again shortly." };
    const { folderId, maxBytes } = await withRLS(ctx, (tx) =>
      authorizeUpload(tx, ctx, request),
    );
    const storagePath = createUploadKey(
      { ...ctx, ...request, folderId },
      request.fileName,
      maxBytes,
      getUploadKeySecret(),
    );

    // Storage checks INSERT when signing, so issue the URL with the service client
    // only after authorizing the user's project, folder, and canonical key.
    const { data, error } = await createAdminClient()
      .storage.from("project-files")
      .createSignedUploadUrl(storagePath);
    if (error || !data)
      return { error: "Failed to generate upload URL. Please try again." };

    return {
      success: true,
      data: {
        ...data,
        storagePath,
        pendingAssetName: request.fileName,
        folderId,
        existingAssetId: request.existingAssetId ?? null,
        autoApproveAfterDays: request.autoApproveAfterDays ?? null,
      },
    };
  } catch (error) {
    return {
      error:
        error instanceof RateLimitUnavailableError
          ? RATE_LIMIT_UNAVAILABLE
          : error instanceof UploadValidationError
            ? error.message
            : "Failed to prepare file upload.",
    };
  }
}

/**
 * Server Action to finalize file version creation in DB and trigger tag revalidations.
 */
export async function createFileVersion(input: unknown): Promise<ActionState> {
  const ctx = await getSessionContext();
  if (!ctx) return { error: "You must be logged in." };

  const parsed = createFileVersionSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  try {
    const success = await checkSharedRateLimit(
      getMutationRateLimiter,
      ctx.userId,
    );
    if (!success)
      return { error: "Too many upload attempts. Try again shortly." };
    const result = await createFileVersionInDb(ctx, parsed.data);

    // Server-side invalidation
    revalidateTag(`org-${ctx.orgId}-files`, { expire: 0 });
    revalidateTag(`org-${ctx.orgId}-asset-${result.asset.id}`, { expire: 0 });

    return {
      success: true,
      data: {
        assetId: result.asset.id,
        versionId: result.version.id,
        versionNumber: result.version.versionNumber,
      },
    };
  } catch (error) {
    return {
      error:
        error instanceof RateLimitUnavailableError
          ? RATE_LIMIT_UNAVAILABLE
          : error instanceof UploadValidationError
            ? error.message
            : "Failed to save the uploaded file.",
    };
  }
}

/**
 * Server Action to delete a file version/asset and trigger tag revalidations.
 */
export async function deleteAssetAction(
  projectId: string,
  assetId: string,
): Promise<ActionState> {
  const ctx = await getSessionContext();
  if (!ctx) return { error: "You must be logged in." };

  if (!z.tuple([z.uuid(), z.uuid()]).safeParse([projectId, assetId]).success) {
    return { error: "Invalid project or file." };
  }

  try {
    const deleted = await deleteAsset(ctx, projectId, assetId);
    if (!deleted) return { error: "File not found." };

    return { success: true };
  } catch (error) {
    return {
      error:
        error instanceof RateLimitUnavailableError
          ? RATE_LIMIT_UNAVAILABLE
          : error instanceof UploadValidationError
            ? error.message
            : "Failed to delete file.",
    };
  }
}
