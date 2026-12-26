import { and, eq, isNotNull, isNull, or, sql } from "drizzle-orm";
import { withSystemRLS } from "@/db/createDrizzleClient";
import type { TransactionScope } from "@/db/rls";
import { assets, fileVersions, projects, shareLinks } from "@/db/schema";
import { privateObject } from "@/lib/storage/private-documents";
import { shareTokenSchema } from "../schemas";
import {
  hashShareToken,
  issueShareProof,
  verifySharePassword,
  verifyShareProof,
} from "./security";

const publicLinkColumns = {
  id: shareLinks.id,
  orgId: shareLinks.orgId,
  entityId: shareLinks.entityId,
  entityType: shareLinks.entityType,
  passwordHash: shareLinks.passwordHash,
};

const views = sql<number>`coalesce(${shareLinks.viewCount}, 0)`;
function eligible(tokenHash: string, countedView = false) {
  return and(
    eq(shareLinks.tokenHash, tokenHash),
    eq(shareLinks.scope, "read_only"),
    isNotNull(shareLinks.orgId),
    isNull(shareLinks.revokedAt),
    or(
      isNull(shareLinks.expiresAt),
      sql`${shareLinks.expiresAt} > clock_timestamp()`,
    ),
    or(
      isNull(shareLinks.maxViews),
      countedView
        ? sql`${views} <= ${shareLinks.maxViews}`
        : sql`${views} < ${shareLinks.maxViews}`,
    ),
  );
}

async function findLink(tx: TransactionScope, tokenHash: string) {
  const [link] = await tx
    .select(publicLinkColumns)
    .from(shareLinks)
    .where(eligible(tokenHash))
    .limit(1);
  return link?.orgId &&
    (link.entityType === "project" || link.entityType === "asset")
    ? { ...link, orgId: link.orgId, entityType: link.entityType, tokenHash }
    : null;
}

type ActiveLink = NonNullable<Awaited<ReturnType<typeof findLink>>>;

const assetDownloadColumns = {
  name: assets.name,
  projectId: assets.projectId,
  versionId: fileVersions.id,
  storagePath: fileVersions.storagePath,
};
const assetProject = and(
  eq(projects.id, assets.projectId),
  eq(projects.orgId, assets.orgId),
);
const currentAssetVersion = and(
  eq(fileVersions.id, assets.currentVersionId),
  eq(fileVersions.assetId, assets.id),
  eq(fileVersions.orgId, assets.orgId),
);

async function findAsset(tx: TransactionScope, link: ActiveLink) {
  const [asset] = await tx
    .select({
      ...assetDownloadColumns,
      status: assets.approvalStatus,
      updatedAt: assets.updatedAt,
    })
    .from(assets)
    .innerJoin(projects, assetProject)
    .leftJoin(fileVersions, currentAssetVersion)
    .where(
      and(
        eq(assets.id, link.entityId),
        eq(assets.orgId, link.orgId),
        isNull(assets.deletedAt),
      ),
    )
    .limit(1);
  return asset;
}

function privateAssetObject(
  asset: { projectId: string; storagePath: string | null },
  orgId: string,
) {
  const object =
    asset.storagePath && privateObject("project-files", asset.storagePath);
  if (!object) return null;
  const parts = object.key.split("/");
  // Existing files may predate the folder component of the upload key.
  return (parts.length === 3 || parts.length === 4) &&
    parts[0] === orgId &&
    parts[1] === asset.projectId
    ? object
    : null;
}

async function findTarget(tx: TransactionScope, link: ActiveLink) {
  if (link.entityType === "project") {
    const project = await tx.query.projects.findFirst({
      columns: { name: true, status: true, deadline: true },
      where: and(
        eq(projects.id, link.entityId),
        eq(projects.orgId, link.orgId),
      ),
    });
    return project ? { kind: "project" as const, ...project } : null;
  }

  const asset = await findAsset(tx, link);
  if (!asset) return null;

  return {
    kind: "asset" as const,
    name: asset.name,
    status: asset.status,
    updatedAt: asset.updatedAt,
    downloadReceipt:
      asset.versionId && privateAssetObject(asset, link.orgId)
        ? issueShareProof("download", { ...link, versionId: asset.versionId })
        : null,
  };
}

/** Resolve an unlocked public view and atomically consume one available view. */
export async function readShare(token: string, unlock?: string) {
  if (!shareTokenSchema.safeParse(token).success)
    return { state: "unavailable" } as const;
  const tokenHash = hashShareToken(token);

  return withSystemRLS(async (tx) => {
    const link = await findLink(tx, tokenHash);
    if (!link) return { state: "unavailable" } as const;

    if (
      link.passwordHash !== null &&
      !verifyShareProof("unlock", link, unlock)
    ) {
      return { state: "locked" } as const;
    }

    const target = await findTarget(tx, link);
    if (!target) return { state: "unavailable" } as const;

    // Postgres rechecks these predicates after waiting on a concurrent update.
    const [counted] = await tx
      .update(shareLinks)
      .set({ viewCount: sql`${views} + 1` })
      .where(
        and(
          eligible(tokenHash),
          eq(shareLinks.id, link.id),
          eq(shareLinks.orgId, link.orgId),
          eq(shareLinks.entityId, link.entityId),
          eq(shareLinks.entityType, link.entityType),
          sql`${shareLinks.passwordHash} IS NOT DISTINCT FROM ${link.passwordHash}`,
        ),
      )
      .returning({ id: shareLinks.id });

    return counted
      ? ({ state: "ready", target } as const)
      : ({ state: "unavailable" } as const);
  });
}

/** Verify the password and issue an unlock proof without consuming a view. */
export async function unlockShare(token: string, password: string) {
  if (!shareTokenSchema.safeParse(token).success) return null;
  const tokenHash = hashShareToken(token);
  const initial = await withSystemRLS((tx) => findLink(tx, tokenHash));
  if (
    !initial?.passwordHash ||
    !(await verifySharePassword(password, initial.passwordHash))
  ) {
    return null;
  }

  const current = await withSystemRLS((tx) => findLink(tx, tokenHash));
  return current?.id === initial.id &&
    current.passwordHash === initial.passwordHash
    ? issueShareProof("unlock", current)
    : null;
}

/** Reauthorize a specific asset version using the receipt from a counted view. */
export async function findShareDownload(token: string, receipt: string | null) {
  if (
    !receipt ||
    receipt.length > 77 ||
    !shareTokenSchema.safeParse(token).success
  )
    return null;
  const tokenHash = hashShareToken(token);

  return withSystemRLS(async (tx) => {
    // Resolve the link and current version together. Row locks make an in-flight
    // revoke, password change, or version change visible before authorizing.
    const [asset] = await tx
      .select({
        ...assetDownloadColumns,
        id: shareLinks.id,
        orgId: assets.orgId,
        passwordHash: shareLinks.passwordHash,
      })
      .from(shareLinks)
      .innerJoin(
        assets,
        and(
          eq(assets.id, shareLinks.entityId),
          eq(assets.orgId, shareLinks.orgId),
        ),
      )
      .innerJoin(projects, assetProject)
      .innerJoin(fileVersions, currentAssetVersion)
      .where(
        and(
          eligible(tokenHash, true),
          eq(shareLinks.entityType, "asset"),
          isNull(assets.deletedAt),
        ),
      )
      .for("share", { of: [shareLinks, assets, fileVersions] });

    if (
      !asset ||
      !verifyShareProof("download", { ...asset, tokenHash }, receipt)
    ) {
      return null;
    }

    const object = privateAssetObject(asset, asset.orgId);
    return object ? { object, name: asset.name } : null;
  });
}
