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
import { withSystemRLS } from "@/db/createDrizzleClient";
import type { TransactionScope } from "@/db/rls";
import {
  activityLogs,
  assets,
  clients,
  comments,
  contacts,
  orgMemberships,
  projectMembers,
  users,
  milestones,
  projects,
} from "@/db/schema";
import type { DigestPeriod } from "../schemas";
import { activeDigestClient } from "./access";
import { digestNotFound } from "./drafts";
import { generateDigestCopy, sourceLimits, type DigestSources } from "./draft";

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
        title: milestones.title,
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
        title: assets.name,
        status: assets.approvalStatus,
      })
      .from(assets)
      .where(activeAsset)
      .orderBy(desc(assets.updatedAt), assets.id)
      .limit(sourceLimits.assets),
    tx
      .select({
        asset: assets.name,
        body: comments.body,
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

/** Read only redaction values after rechecking the actor and exact project/client binding. */
export async function generateScopedDigestCopy(
  sources: DigestSources,
  { orgId, projectId, clientId }: Required<ProjectIdentity>,
  userId: string,
) {
  const identifiers = await withSystemRLS(async (tx) => {
    const membership = and(
      eq(orgMemberships.orgId, orgId),
      eq(orgMemberships.userId, userId),
      or(
        inArray(orgMemberships.role, ["owner", "admin"]),
        and(
          eq(orgMemberships.role, "member"),
          exists(
            tx
              .select({ id: projectMembers.projectId })
              .from(projectMembers)
              .where(
                and(
                  eq(projectMembers.projectId, projectId),
                  eq(projectMembers.userId, userId),
                ),
              ),
          ),
        ),
      ),
    );
    // Users RLS is self-only. The privileged read remains bound to the selected client and project.
    const [recipient] = await tx
      .select({
        recipientEmail: clients.email,
        contactName: clients.contactName,
        accountName: users.name,
        accountEmail: users.email,
        accountPhone: users.phone,
      })
      .from(projects)
      .innerJoin(orgMemberships, membership)
      .innerJoin(
        clients,
        and(activeDigestClient(orgId), eq(clients.id, projects.clientId)),
      )
      .leftJoin(users, eq(users.id, clients.userId))
      .where(
        and(
          eq(projects.orgId, orgId),
          eq(projects.id, projectId),
          eq(projects.clientId, clientId),
          ne(projects.status, "archived"),
        ),
      )
      .for("share", { of: [projects, clients, orgMemberships] });
    if (!recipient) throw digestNotFound();
    const linkedContacts = await tx
      .select({
        name: contacts.name,
        email: contacts.email,
        phone: contacts.phone,
      })
      .from(contacts)
      .where(and(eq(contacts.orgId, orgId), eq(contacts.clientId, clientId)));
    return [recipient, ...linkedContacts].flatMap((entry) =>
      Object.values(entry),
    );
  });
  return generateDigestCopy(sources, identifiers);
}
