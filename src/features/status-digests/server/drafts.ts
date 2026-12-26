import { TRPCError } from "@trpc/server";
import { and, desc, eq, exists, sql } from "drizzle-orm";
import type { TransactionScope } from "@/db/rls";
import { clients, projects, statusDigests as digests } from "@/db/schema";
import {
  changeOrderLength,
  changeOrderLimit,
  type DigestCopy,
  type DigestPeriod,
} from "../schemas";
import { activeDigestClient } from "./access";
import {
  digestDeliverySecret,
  readDigestDelivery,
  type DigestEmailOutcome,
} from "./delivery-log";
import { digestReviewFields, digestReviewHash } from "./review-hash";

const pageSize = 12;
const identity = {
  id: digests.id,
  status: digests.status,
  updatedAt: digests.updatedAt,
};
const listing = {
  ...identity,
  projectName: projects.name,
  periodStart: digests.periodStart,
  periodEnd: digests.periodEnd,
  ...digestReviewFields,
  projectId: digests.projectId,
  changeOrdersJson: digests.changeOrdersJson,
  sentAt: digests.sentAt,
};

type DraftKey = DigestPeriod & {
  orgId: string;
  projectId: string;
  clientId: string;
};

/** Match only an existing digest for the scoped project, client, and reporting period. */
export function findPeriodDigest(tx: TransactionScope, key: DraftKey) {
  return tx.query.statusDigests.findFirst({
    where: and(
      eq(digests.orgId, key.orgId),
      eq(digests.projectId, key.projectId),
      eq(digests.clientId, key.clientId),
      eq(digests.periodStart, key.periodStart),
      eq(digests.periodEnd, key.periodEnd),
    ),
    columns: { id: true, status: true, updatedAt: true },
  });
}

/** Insert a draft once, preserving existing drafts and sent digests across retries. */
export async function insertDigestDraft(
  tx: TransactionScope,
  key: DraftKey,
  createdBy: string,
  copy: DigestCopy,
) {
  const [row] = await tx
    .insert(digests)
    .values({
      ...key,
      createdBy,
      summaryMarkdown: copy.summaryMarkdown,
      changeOrdersJson: copy.changeOrders,
      status: "draft",
    })
    .onConflictDoNothing({
      target: [
        digests.orgId,
        digests.projectId,
        digests.periodStart,
        digests.periodEnd,
      ],
    })
    .returning(identity);
  return row;
}

/** Translate a missing digest or project into the same scoped error. */
export function digestNotFound() {
  return new TRPCError({
    code: "NOT_FOUND",
    message: "Digest or project not found in this workspace.",
  });
}

/** Tell the editor to load the current revision before retrying a stale write. */
export function digestChanged() {
  return new TRPCError({
    code: "CONFLICT",
    message: "This digest changed. Refresh it and review the latest version.",
  });
}

/** Carry the database revision to the client for optimistic concurrency checks. */
export function digestIdentity({
  updatedAt,
  ...row
}: {
  id: string;
  status: "draft" | "sent";
  updatedAt: Date;
}) {
  return { ...row, revision: updatedAt.toISOString() };
}

/** Read one page for the team or the client's own delivered digests. */
export async function listDigests(
  tx: TransactionScope,
  orgId: string,
  options: {
    page: number;
    status?: "draft" | "sent";
    portal?: { userId: string; clientId: string };
    digestId?: string;
  },
) {
  const rows = await tx
    .select(listing)
    .from(digests)
    .innerJoin(
      projects,
      and(
        eq(projects.id, digests.projectId),
        eq(projects.orgId, digests.orgId),
        eq(projects.clientId, digests.clientId),
      ),
    )
    .innerJoin(
      clients,
      and(eq(clients.id, digests.clientId), eq(clients.orgId, digests.orgId)),
    )
    .where(
      and(
        eq(digests.orgId, orgId),
        options.portal
          ? and(
              activeDigestClient(orgId),
              eq(clients.userId, options.portal.userId),
              eq(digests.clientId, options.portal.clientId),
              eq(digests.status, "sent"),
            )
          : undefined,
        options.status ? eq(digests.status, options.status) : undefined,
        options.digestId ? eq(digests.id, options.digestId) : undefined,
      ),
    )
    .orderBy(desc(digests.periodEnd), desc(digests.createdAt), desc(digests.id))
    .limit(pageSize + 1)
    .offset((options.page - 1) * pageSize);
  const secret = digestDeliverySecret();
  const items = await Promise.all(
    rows
      .slice(0, pageSize)
      .map(
        async ({
          changeOrdersJson,
          updatedAt,
          rawOrders,
          rawRevision,
          projectId,
          ...row
        }) => {
          const reviewHash =
            row.status === "draft"
              ? digestReviewHash({
                  summaryMarkdown: row.summaryMarkdown,
                  rawOrders,
                  rawRevision,
                })
              : null;
          let emailOutcome: DigestEmailOutcome | null = null;
          if (!options.portal && options.digestId && row.status === "sent") {
            emailOutcome = "email_unavailable";
            if (secret) {
              try {
                const delivery = await readDigestDelivery(
                  tx,
                  { orgId, projectId, id: row.id },
                  secret,
                );
                emailOutcome =
                  delivery?.outcome === "email_attempt"
                    ? "email_unknown"
                    : (delivery?.outcome ?? null);
              } catch (error) {
                if (!(error instanceof TRPCError) || error.code !== "CONFLICT")
                  throw error;
              }
            }
          }
          return {
            ...row,
            revision: updatedAt.toISOString(),
            reviewHash,
            emailOutcome,
            // The hash covers the raw row, including older values this UI cannot display.
            changeOrders: Array.isArray(changeOrdersJson)
              ? changeOrdersJson
                  .filter(
                    (item): item is string =>
                      typeof item === "string" && item.trim().length > 0,
                  )
                  .slice(0, changeOrderLimit)
                  .map((item) => item.slice(0, changeOrderLength))
              : [],
          };
        },
      ),
  );
  return {
    items,
    hasNextPage: rows.length > pageSize,
  };
}

/** Save only the exact draft revision so updates cannot overwrite work reviewed in another tab. */
export async function editDigestDraft(
  tx: TransactionScope,
  orgId: string,
  {
    id,
    revision,
    summaryMarkdown,
    changeOrders,
  }: DigestCopy & { id: string; revision: string },
) {
  // Reuse project visibility in the write so members cannot edit a digest hidden from their queue.
  const visibleProject = tx
    .select({ id: projects.id })
    .from(projects)
    .where(
      and(
        eq(projects.orgId, digests.orgId),
        eq(projects.id, digests.projectId),
        eq(projects.clientId, digests.clientId),
      ),
    );
  const where = and(
    eq(digests.orgId, orgId),
    eq(digests.id, id),
    exists(visibleProject),
  );
  const [row] = await tx
    .update(digests)
    .set({
      summaryMarkdown,
      changeOrdersJson: changeOrders,
      updatedAt: sql`greatest(clock_timestamp(), ${digests.updatedAt} + interval '1 millisecond')`,
    })
    .where(
      and(
        where,
        eq(digests.status, "draft"),
        sql`date_trunc('milliseconds', ${digests.updatedAt}) = ${revision}::timestamptz`,
      ),
    )
    .returning(identity);
  if (row) return digestIdentity(row);
  const [existing] = await tx
    .select({ id: digests.id })
    .from(digests)
    .where(where)
    .limit(1);
  if (!existing) throw digestNotFound();
  throw digestChanged();
}

export type DigestItem = Awaited<
  ReturnType<typeof listDigests>
>["items"][number];
