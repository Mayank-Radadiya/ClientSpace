import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { TransactionScope } from "@/db/rls";
import { comments, orgMemberships } from "@/db/schema";

const authorColumns = { name: true, avatarUrl: true, email: true } as const;

/** Read proof threads in bulk under the caller's existing project RLS. */
export async function loadProofAnnotations(
  tx: TransactionScope,
  orgId: string,
  assetIds: string[],
) {
  if (assetIds.length === 0)
    return new Map<
      string,
      Awaited<ReturnType<typeof projectProofAnnotations>>
    >();
  const rows = await projectProofAnnotations(tx, orgId, assetIds);
  const byAsset = new Map<string, typeof rows>();
  for (const row of rows) {
    if (!row.assetId) continue;
    const list = byAsset.get(row.assetId);
    if (list) list.push(row);
    else byAsset.set(row.assetId, [row]);
  }
  return byAsset;
}

async function projectProofAnnotations(
  tx: TransactionScope,
  orgId: string,
  assetIds: string[],
) {
  const roots = await tx.query.comments.findMany({
    where: and(
      eq(comments.orgId, orgId),
      inArray(comments.assetId, assetIds),
      eq(comments.hidden, false),
      isNull(comments.parentId),
      isNull(comments.deletedAt),
    ),
    with: {
      author: { columns: authorColumns },
      replies: {
        where: and(
          eq(comments.orgId, orgId),
          inArray(comments.assetId, assetIds),
          eq(comments.hidden, false),
          isNull(comments.deletedAt),
        ),
        with: { author: { columns: authorColumns } },
        orderBy: [asc(comments.createdAt)],
      },
    },
  });

  const authorIds = [
    ...new Set(
      roots.flatMap((row) => [
        row.authorId,
        ...row.replies.map((reply) => reply.authorId),
      ]),
    ),
  ];
  const memberships = authorIds.length
    ? await tx.query.orgMemberships.findMany({
        where: and(
          eq(orgMemberships.orgId, orgId),
          inArray(orgMemberships.userId, authorIds),
        ),
        columns: { userId: true, role: true },
      })
    : [];
  const roles = new Map(memberships.map(({ userId, role }) => [userId, role]));

  function projectAuthor<
    T extends {
      authorId: string;
      author: {
        name: string | null;
        avatarUrl: string | null;
        email: string | null;
      } | null;
    },
  >(row: T) {
    return {
      ...row,
      author: {
        id: row.authorId,
        name: row.author?.name ?? (row.author?.email ? null : "Unknown author"),
        avatarUrl: row.author?.avatarUrl ?? null,
        email: row.author?.email ?? "",
        role: roles.get(row.authorId) ?? null,
      },
    };
  }

  return roots
    .map((root) => ({
      ...projectAuthor(root),
      replies: root.replies
        .filter((reply) => reply.assetId === root.assetId)
        .map(projectAuthor),
    }))
    .sort(
      (a, b) => (a.metadata?.pinNumber ?? 0) - (b.metadata?.pinNumber ?? 0),
    );
}
