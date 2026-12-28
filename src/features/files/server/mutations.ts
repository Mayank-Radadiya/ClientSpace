import { hkdfSync } from "node:crypto";
import { withRLS, withSystemRLS } from "@/db/createDrizzleClient";
import type { TransactionScope } from "@/db/rls";
import { revalidateTag } from "next/cache";
import { privateObject } from "@/lib/storage/private-documents";
import {
  and,
  count,
  eq,
  inArray,
  isNotNull,
  isNull,
  ne,
  sql,
} from "drizzle-orm";
import {
  assets,
  clients,
  fileVersions,
  folders,
  organizations,
  projectMembers,
  projects,
} from "@/db/schema";
import { PLAN_LIMITS } from "@/config/plans";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  UploadValidationError,
  verifyUploadKey,
} from "@/lib/storage/upload-keys";
import { cleanupUnreferencedObjects } from "./storage-cleanup";
import type { CreateFileVersionInput } from "../schemas";

type FileContext = { orgId: string; userId: string; role: string };

/** Use a dedicated upload key or derive a purpose-specific subkey during rollout. */
export function getUploadKeySecret(): string {
  const dedicated = process.env.UPLOAD_KEY_SECRET;
  if (dedicated?.trim()) return dedicated;

  const root =
    process.env.INTERNAL_API_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!root) throw new Error("Upload storage is unavailable.");
  return Buffer.from(
    hkdfSync("sha256", root, "", "clientspace:upload-key:v1", 32),
  ).toString("base64url");
}

/** Resolve the current user's permitted upload destination and size limit. */
export async function authorizeUpload(
  tx: TransactionScope,
  ctx: FileContext,
  input: {
    projectId: string;
    folderId?: string | null;
    existingAssetId?: string | null;
  },
) {
  const project = await tx.query.projects.findFirst({
    where: and(eq(projects.id, input.projectId), eq(projects.orgId, ctx.orgId)),
    columns: { id: true, clientId: true },
  });
  if (!project) throw new UploadValidationError("Project not found.");

  if (ctx.role === "client") {
    const client =
      project.clientId &&
      (await tx.query.clients.findFirst({
        where: and(
          eq(clients.id, project.clientId),
          eq(clients.orgId, ctx.orgId),
          eq(clients.userId, ctx.userId),
          eq(clients.status, "active"),
          ne(clients.lifecycleStatus, "archived"),
        ),
        columns: { id: true },
      }));
    if (!client)
      throw new UploadValidationError(
        "You do not have access to this project.",
      );
  } else if (ctx.role !== "owner" && ctx.role !== "admin") {
    const member = await tx.query.projectMembers.findFirst({
      where: and(
        eq(projectMembers.projectId, project.id),
        eq(projectMembers.userId, ctx.userId),
      ),
      columns: { projectId: true },
    });
    if (!member)
      throw new UploadValidationError(
        "You do not have access to this project.",
      );
  }

  const existing =
    input.existingAssetId &&
    (await tx.query.assets.findFirst({
      where: and(
        eq(assets.id, input.existingAssetId),
        eq(assets.projectId, project.id),
        eq(assets.orgId, ctx.orgId),
        isNull(assets.deletedAt),
      ),
      columns: { id: true, folderId: true },
    }));
  if (input.existingAssetId && !existing)
    throw new UploadValidationError("Asset not found in this project.");
  const folderId = existing ? existing.folderId : (input.folderId ?? null);
  if (existing && input.folderId != null && input.folderId !== folderId) {
    throw new UploadValidationError("The asset belongs to a different folder.");
  }

  const folder =
    folderId &&
    (await tx.query.folders.findFirst({
      where: and(
        eq(folders.id, folderId),
        eq(folders.projectId, project.id),
        eq(folders.orgId, ctx.orgId),
      ),
      columns: { name: true },
    }));
  if (folderId && !folder)
    throw new UploadValidationError("Folder not found in this project.");
  if (ctx.role === "client" && (!folder || folder.name !== "Client Uploads")) {
    throw new UploadValidationError(
      "Clients can only upload to the 'Client Uploads' folder.",
    );
  }

  const org = await tx.query.organizations.findFirst({
    where: eq(organizations.id, ctx.orgId),
    columns: { plan: true },
  });
  return {
    folderId,
    maxBytes: PLAN_LIMITS[org?.plan ?? "starter"].maxUploadSizeBytes,
  };
}

/** Verify an issued upload and atomically record the asset and version. */
export async function createFileVersionInDb(
  ctx: FileContext,
  input: CreateFileVersionInput,
) {
  return withRLS(ctx, async (tx) => {
    const lockKey = `file-version:${input.existingAssetId ?? input.storagePath}`;
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`);
    const { folderId, maxBytes } = await authorizeUpload(tx, ctx, input);
    const scope = { ...ctx, ...input, folderId };

    if (
      !verifyUploadKey(
        scope,
        input.storagePath,
        input.fileName ?? undefined,
        maxBytes,
        getUploadKeySecret(),
      )
    ) {
      throw new UploadValidationError(
        "Invalid upload. Request a new upload URL and try again.",
      );
    }

    const existingVersion = await tx.query.fileVersions.findFirst({
      where: and(
        eq(fileVersions.orgId, ctx.orgId),
        eq(fileVersions.storagePath, input.storagePath),
        eq(fileVersions.uploadedBy, ctx.userId),
      ),
      with: { asset: true },
    });
    if (existingVersion?.asset && !existingVersion.asset.deletedAt) {
      const { asset, ...version } = existingVersion;
      return { asset, version };
    }
    if (existingVersion)
      throw new UploadValidationError("This upload belongs to a deleted file.");

    const { data: object, error } = await createAdminClient()
      .storage.from("project-files")
      .info(input.storagePath);
    if (
      error ||
      !object ||
      object.size !== input.fileSize ||
      object.contentType !== input.fileType
    ) {
      throw new UploadValidationError(
        "The uploaded object does not match the requested file size or type.",
      );
    }

    let assetId = input.existingAssetId;
    if (!assetId) {
      if (!input.fileName)
        throw new UploadValidationError(
          "File name is required for new assets.",
        );
      const [asset] = await tx
        .insert(assets)
        .values({
          orgId: ctx.orgId,
          projectId: input.projectId,
          folderId,
          name: input.fileName.replace(/\p{Cc}/gu, "").trim(),
          type: input.fileType,
          approvalStatus: "pending_review",
        })
        .returning({ id: assets.id });
      if (!asset) throw new Error("Failed to insert asset.");
      assetId = asset.id;
    }

    const [countResult] = await tx
      .select({ count: count() })
      .from(fileVersions)
      .where(
        and(
          eq(fileVersions.assetId, assetId),
          eq(fileVersions.orgId, ctx.orgId),
        ),
      );
    const [version] = await tx
      .insert(fileVersions)
      .values({
        orgId: ctx.orgId,
        assetId,
        versionNumber: (countResult?.count ?? 0) + 1,
        storagePath: input.storagePath,
        size: input.fileSize,
        uploadedBy: ctx.userId,
      })
      .returning();
    if (!version) throw new Error("Failed to insert file version.");

    const [asset] = await tx
      .update(assets)
      .set({
        approvalStatus: "pending_review",
        type: input.fileType,
        currentVersionId: version.id,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(assets.id, assetId),
          eq(assets.orgId, ctx.orgId),
          eq(assets.projectId, input.projectId),
          isNull(assets.deletedAt),
        ),
      )
      .returning();
    if (!asset) throw new Error("Failed to update asset.");
    return { asset, version };
  });
}

/** Delete a file visible to the assigned team in the active organization. */
export async function deleteAsset(
  ctx: FileContext,
  projectId: string,
  assetId: string,
) {
  if (ctx.role === "client") {
    throw new UploadValidationError("Clients cannot delete files.");
  }

  const deleted = await withRLS(ctx, async (tx) => {
    if (ctx.role !== "owner" && ctx.role !== "admin") {
      const assignment = await tx.query.projectMembers.findFirst({
        where: and(
          eq(projectMembers.projectId, projectId),
          eq(projectMembers.userId, ctx.userId),
        ),
        columns: { projectId: true },
      });
      if (!assignment) return null;
    }

    const [updated] = await tx
      .update(assets)
      .set({ deletedAt: new Date() })
      .where(
        and(
          eq(assets.id, assetId),
          eq(assets.projectId, projectId),
          eq(assets.orgId, ctx.orgId),
          isNull(assets.deletedAt),
        ),
      )
      .returning({
        id: assets.id,
        name: assets.name,
        type: assets.type,
        approvalStatus: assets.approvalStatus,
        currentVersionId: assets.currentVersionId,
        projectId: assets.projectId,
        orgId: assets.orgId,
        folderId: assets.folderId,
        createdAt: assets.createdAt,
        updatedAt: assets.updatedAt,
      });
    // Tombstones retain version keys so the same authorized delete can retry cleanup.
    const asset =
      updated ??
      (await tx.query.assets.findFirst({
        where: and(
          eq(assets.id, assetId),
          eq(assets.projectId, projectId),
          eq(assets.orgId, ctx.orgId),
          isNotNull(assets.deletedAt),
        ),
        columns: {
          id: true,
          name: true,
          type: true,
          approvalStatus: true,
          currentVersionId: true,
          projectId: true,
          orgId: true,
          folderId: true,
          createdAt: true,
          updatedAt: true,
        },
      }));
    if (!asset) return null;

    const versions = await tx
      .select({ storagePath: fileVersions.storagePath })
      .from(fileVersions)
      .where(
        and(
          eq(fileVersions.orgId, ctx.orgId),
          eq(fileVersions.assetId, asset.id),
        ),
      );
    return { asset, versions };
  });

  if (!deleted) return null;

  // Remove storage objects only after the guarded deletion has committed.
  const paths = [
    ...new Set(deleted.versions.map(({ storagePath }) => storagePath)),
  ].filter(
    (path) =>
      path.startsWith(`${ctx.orgId}/${projectId}/`) &&
      privateObject("project-files", path),
  );
  await cleanupUnreferencedObjects(
    "project-files",
    paths,
    async () => {
      // Preserve keys still referenced by any live asset, including legacy shared versions.
      const retained = await withSystemRLS((tx) =>
        tx
          .select({ path: fileVersions.storagePath })
          .from(fileVersions)
          .innerJoin(assets, eq(assets.id, fileVersions.assetId))
          .where(
            and(
              inArray(fileVersions.storagePath, paths),
              isNull(assets.deletedAt),
            ),
          ),
      );
      return new Set(retained.map(({ path }) => path));
    },
    { orgId: ctx.orgId, projectId, assetId },
  );

  revalidateTag(`org-${ctx.orgId}-files`, { expire: 0 });
  revalidateTag(`org-${ctx.orgId}-asset-${assetId}`, { expire: 0 });
  return deleted.asset;
}
