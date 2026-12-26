import { and, eq, gt, inArray, ne } from "drizzle-orm";
import { withSystemRLS } from "@/db/createDrizzleClient";
import type { TransactionScope } from "@/db/rls";
import { clients, organizations, orgMemberships, projects } from "@/db/schema";
import type { DigestPeriod } from "../schemas";
import { findPeriodDigest, insertDigestDraft } from "./drafts";
import {
  findDigestProject,
  generateScopedDigestCopy,
  readDigestSources,
} from "./sources";

const activeStatuses = ["not_started", "in_progress", "review"] as const;
const day = 86_400_000;
export const weeklyPageSize = 12;

type WeeklyTarget = {
  orgId: string;
  projectId: string;
  clientId: string;
  createdBy: string;
};

/** Report the last fully completed Monday–Sunday week in UTC. */
export function previousDigestWeek(now: Date): DigestPeriod {
  const dayStart = Date.parse(
    `${now.toISOString().slice(0, 10)}T00:00:00.000Z`,
  );
  const thisMonday = dayStart - ((now.getUTCDay() + 6) % 7) * day;
  return {
    periodStart: new Date(thisMonday - 7 * day).toISOString().slice(0, 10),
    periodEnd: new Date(thisMonday - day).toISOString().slice(0, 10),
  };
}

/** Page through active projects paired with their exact client and current workspace owner. */
export function listWeeklyTargets(cursor?: string): Promise<WeeklyTarget[]> {
  return withSystemRLS((tx) =>
    tx
      .select({
        orgId: projects.orgId,
        projectId: projects.id,
        clientId: projects.clientId,
        createdBy: orgMemberships.userId,
      })
      .from(projects)
      .innerJoin(
        clients,
        and(
          eq(clients.orgId, projects.orgId),
          eq(clients.id, projects.clientId),
          eq(clients.status, "active"),
          ne(clients.lifecycleStatus, "archived"),
        ),
      )
      .innerJoin(organizations, eq(organizations.id, projects.orgId))
      .innerJoin(
        orgMemberships,
        and(
          eq(orgMemberships.orgId, projects.orgId),
          eq(orgMemberships.userId, organizations.ownerId),
          inArray(orgMemberships.role, ["owner", "admin"]),
        ),
      )
      .where(
        and(
          inArray(projects.status, activeStatuses),
          cursor ? gt(projects.id, cursor) : undefined,
        ),
      )
      .orderBy(projects.id)
      .limit(weeklyPageSize),
  );
}

async function weeklyTargetIsActive(
  tx: TransactionScope,
  { orgId, projectId, clientId, createdBy }: WeeklyTarget,
) {
  const [match] = await tx
    .select({ id: projects.id })
    .from(projects)
    .innerJoin(
      organizations,
      and(eq(organizations.id, orgId), eq(organizations.ownerId, createdBy)),
    )
    .innerJoin(
      orgMemberships,
      and(
        eq(orgMemberships.orgId, orgId),
        eq(orgMemberships.userId, createdBy),
        inArray(orgMemberships.role, ["owner", "admin"]),
      ),
    )
    .where(
      and(
        eq(projects.orgId, orgId),
        eq(projects.id, projectId),
        eq(projects.clientId, clientId),
        inArray(projects.status, activeStatuses),
      ),
    );
  return Boolean(match);
}

/** Generate an idempotent draft for one weekly target without holding a transaction open during AI work. */
export async function createWeeklyDraft(
  target: WeeklyTarget,
  period: DigestPeriod,
) {
  const { orgId, projectId, clientId, createdBy } = target;
  const key = { orgId, projectId, clientId, ...period };
  const sources = await withSystemRLS(async (tx) => {
    if (await findPeriodDigest(tx, key)) return;
    if (!(await weeklyTargetIsActive(tx, target))) return;
    const project = await findDigestProject(tx, key);
    if (project) return readDigestSources(tx, project, period);
  });
  if (!sources) return false;

  const { copy } = await generateScopedDigestCopy(sources, key, createdBy);
  return withSystemRLS(async (tx) => {
    if (
      !(await weeklyTargetIsActive(tx, target)) ||
      !(await findDigestProject(tx, key))
    )
      return false;
    return Boolean(await insertDigestDraft(tx, key, createdBy, copy));
  });
}
