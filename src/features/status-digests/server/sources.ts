import {
  and,
  desc,
  eq,
  exists,
  gte,
  inArray,
  isNull,
  lt,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { TransactionScope } from "@/db/rls";
import {
  activityLogs,
  assets,
  clients,
  comments,
  milestones,
  projects,
} from "@/db/schema";
import type { DigestPeriod } from "../schemas";
import { activeDigestClient } from "./access";
import { sourceLimits, type DigestSources } from "./draft";

type ProjectIdentity = { orgId: string; projectId: string; clientId?: string };

/** Find an active client project using exact tenant and project references. */
export async function findDigestProject(
  tx: TransactionScope,
  { orgId, projectId, clientId }: ProjectIdentity,
) {
  const [target] = await tx
    .select({
      orgId: projects.orgId,
      projectId: projects.id,
      clientId: projects.clientId,
      project: projects.name,
    })
    .from(projects)
    .innerJoin(
      clients,
      and(eq(clients.id, projects.clientId), activeDigestClient(orgId)),
    )
    .where(
      and(
        eq(projects.orgId, orgId),
        eq(projects.id, projectId),
        clientId ? eq(projects.clientId, clientId) : undefined,
        ne(projects.status, "archived"),
      ),
    )
    .limit(1);
  return target;
}

type DigestProject = NonNullable<Awaited<ReturnType<typeof findDigestProject>>>;

/** Load only allowlisted facts from the target project's client-facing records. */
export async function readDigestSources(
  tx: TransactionScope,
  { orgId, projectId, clientId, project }: DigestProject,
  period: DigestPeriod,
): Promise<DigestSources> {
  const start = new Date(`${period.periodStart}T00:00:00.000Z`);
  const end = new Date(
    Date.parse(`${period.periodEnd}T00:00:00.000Z`) + 86_400_000,
  );
  // The project-client binding must still hold when each source query reads its rows.
  const currentProject = exists(
    tx
      .select({ id: projects.id })
      .from(projects)
      .innerJoin(
        clients,
        and(eq(clients.id, projects.clientId), activeDigestClient(orgId)),
      )
      .where(
        and(
          eq(projects.orgId, orgId),
          eq(projects.id, projectId),
          eq(projects.clientId, clientId),
        ),
      ),
  );
  const loggedUpdate = tx
    .select({ id: activityLogs.id })
    .from(activityLogs)
    .where(
      and(
        eq(activityLogs.orgId, orgId),
        eq(activityLogs.projectId, projectId),
        gte(activityLogs.createdAt, start),
        lt(activityLogs.createdAt, end),
        inArray(activityLogs.eventType, [
          "milestone.completed",
          "milestone.created",
          "milestone.updated",
          "milestone_completed",
          "milestone_created",
          "milestone_updated",
        ]),
        or(
          sql`${activityLogs.metadata}->>'milestoneId' = ${milestones.id}::text`,
          sql`${activityLogs.metadata}->>'title' = ${milestones.title}`,
        ),
      ),
    );
  const parent = alias(comments, "digest_proof_parent");
  const unresolvedParent = exists(
    tx
      .select({ id: parent.id })
      .from(parent)
      .where(
        and(
          eq(parent.id, comments.parentId),
          eq(parent.orgId, orgId),
          eq(parent.projectId, projectId),
          eq(parent.assetId, comments.assetId),
          isNull(parent.parentId),
          isNull(parent.deletedAt),
          eq(parent.hidden, false),
          eq(parent.resolved, false),
          lt(parent.createdAt, end),
        ),
      ),
  );
  const activeAsset = and(
    currentProject,
    eq(assets.orgId, orgId),
    eq(assets.projectId, projectId),
    isNull(assets.deletedAt),
    lt(assets.createdAt, end),
  );
  const [milestoneFacts, assetFacts, proofingFacts] = await Promise.all([
    tx
      .select({
        title: sql<string>`left(${milestones.title}, ${sourceLimits.title})`,
        status: milestones.status,
      })
      .from(milestones)
      .where(
        and(
          currentProject,
          eq(milestones.orgId, orgId),
          eq(milestones.projectId, projectId),
          or(
            and(
              gte(milestones.completedAt, start),
              lt(milestones.completedAt, end),
            ),
            exists(loggedUpdate),
          ),
        ),
      )
      .orderBy(desc(milestones.completedAt), milestones.id)
      .limit(sourceLimits.milestones),
    tx
      .select({
        title: sql<string>`left(${assets.name}, ${sourceLimits.title})`,
        status: assets.approvalStatus,
      })
      .from(assets)
      .where(activeAsset)
      .orderBy(desc(assets.updatedAt), assets.id)
      .limit(sourceLimits.assets),
    tx
      .select({
        asset: sql<string>`left(${assets.name}, ${sourceLimits.title})`,
        body: sql<string>`left(${comments.body}, ${sourceLimits.comment})`,
        status: assets.approvalStatus,
      })
      .from(comments)
      .innerJoin(assets, and(activeAsset, eq(assets.id, comments.assetId)))
      .innerJoin(
        clients,
        and(
          activeDigestClient(orgId),
          eq(clients.id, clientId),
          eq(clients.userId, comments.authorId),
        ),
      )
      .where(
        and(
          eq(comments.orgId, orgId),
          eq(comments.projectId, projectId),
          eq(comments.hidden, false),
          eq(comments.resolved, false),
          isNull(comments.deletedAt),
          or(isNull(comments.parentId), unresolvedParent),
          lt(comments.createdAt, end),
        ),
      )
      .orderBy(desc(comments.createdAt), comments.id)
      .limit(sourceLimits.comments),
  ]);

  return {
    project,
    period,
    milestones: milestoneFacts,
    assets: assetFacts,
    comments: proofingFacts,
  };
}
