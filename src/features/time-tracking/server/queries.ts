import {
  and,
  asc,
  desc,
  eq,
  gte,
  ilike,
  isNotNull,
  isNull,
  lte,
  sql,
  type SQL,
} from "drizzle-orm";
import type { z } from "zod";
import type { TransactionScope } from "@/db/rls";
import { milestones, projects, timeEntries } from "@/db/schema";
import type { listEntriesInput, listProjectsInput } from "../schemas";
import {
  entryScope,
  projectScope,
  requireTimeMilestone,
  requireTimeProject,
  type TimeActor,
} from "./access";
import { roundedEntryCentsSql } from "./money";

const projectPageSize = 50;

/** Lists projects available to this workspace actor for use in the time workspace. */
export async function listTimeProjects(
  tx: TransactionScope,
  actor: TimeActor,
  input: z.output<typeof listProjectsInput>,
) {
  const search = input.search?.replace(/[\\%_]/g, "\\$&");
  const rows = await tx
    .select({ id: projects.id, name: projects.name })
    .from(projects)
    .where(
      and(
        projectScope(tx, actor),
        search ? ilike(projects.name, `%${search}%`) : undefined,
      ),
    )
    .orderBy(asc(projects.name), asc(projects.id))
    .limit(projectPageSize + 1)
    .offset((input.page - 1) * projectPageSize);
  return {
    projects: rows.slice(0, projectPageSize),
    hasMore: rows.length > projectPageSize,
  };
}

async function collectTotals(tx: TransactionScope, where: SQL | undefined) {
  const groups = await tx
    .select({
      currency: timeEntries.currency,
      count: sql<number>`count(*)`.mapWith(Number),
      loggedMinutes: sql<number>`sum(${timeEntries.durationMinutes})`.mapWith(
        Number,
      ),
      billableMinutes:
        sql<number>`coalesce(sum(${timeEntries.durationMinutes}) filter (where ${timeEntries.billable}), 0)`.mapWith(
          Number,
        ),
      billableCents:
        sql<number>`coalesce(sum(${roundedEntryCentsSql}) filter (where ${timeEntries.billable}), 0)`.mapWith(
          Number,
        ),
      unbilledCents:
        sql<number>`sum(${roundedEntryCentsSql}) filter (where ${timeEntries.billable} and ${timeEntries.billedInvoiceId} is null)`.mapWith(
          Number,
        ),
    })
    .from(timeEntries)
    .where(where)
    .groupBy(timeEntries.currency)
    .orderBy(asc(timeEntries.currency));

  const totalCount = groups.reduce((total, group) => total + group.count, 0);
  const loggedMinutes = groups.reduce(
    (total, group) => total + group.loggedMinutes,
    0,
  );
  const billableMinutes = groups.reduce(
    (total, group) => total + group.billableMinutes,
    0,
  );
  return {
    totalCount,
    totals: {
      loggedMinutes,
      billableMinutes,
      nonBillableMinutes: loggedMinutes - billableMinutes,
      billableByCurrency: groups
        .filter((group) => group.billableMinutes > 0)
        .map(({ currency, billableCents }) => ({
          currency,
          amountCents: billableCents,
        })),
      unbilledByCurrency: groups.flatMap(({ currency, unbilledCents }) =>
        unbilledCents === null
          ? []
          : [{ currency, amountCents: unbilledCents }],
      ),
    },
  };
}

/** Lists scoped entries and computes totals over all matching rows independently of pagination. */
export async function listTimeEntries(
  tx: TransactionScope,
  actor: TimeActor,
  input: z.output<typeof listEntriesInput>,
) {
  if (input.projectId) {
    await requireTimeProject(tx, actor, input.projectId);
    if (input.milestoneId)
      await requireTimeMilestone(tx, actor, input.projectId, input.milestoneId);
  }
  const where = and(
    entryScope(tx, actor),
    input.projectId ? eq(timeEntries.projectId, input.projectId) : undefined,
    input.milestoneId
      ? eq(timeEntries.milestoneId, input.milestoneId)
      : undefined,
    input.billable === undefined
      ? undefined
      : eq(timeEntries.billable, input.billable),
    input.billed === undefined
      ? undefined
      : input.billed
        ? isNotNull(timeEntries.billedInvoiceId)
        : isNull(timeEntries.billedInvoiceId),
    input.from ? gte(timeEntries.entryDate, input.from) : undefined,
    input.to ? lte(timeEntries.entryDate, input.to) : undefined,
  );
  const entries = await tx
    .select({
      id: timeEntries.id,
      projectId: timeEntries.projectId,
      projectName: projects.name,
      milestoneId: timeEntries.milestoneId,
      milestoneName: milestones.title,
      userId: timeEntries.userId,
      description: timeEntries.description,
      durationMinutes: timeEntries.durationMinutes,
      hourlyRateCents: timeEntries.hourlyRateCents,
      currency: timeEntries.currency,
      billable: timeEntries.billable,
      billedInvoiceId: timeEntries.billedInvoiceId,
      entryDate: timeEntries.entryDate,
      amountCents: roundedEntryCentsSql.mapWith(Number),
    })
    .from(timeEntries)
    .innerJoin(
      projects,
      and(
        eq(projects.orgId, timeEntries.orgId),
        eq(projects.id, timeEntries.projectId),
      ),
    )
    .leftJoin(
      milestones,
      and(
        eq(milestones.orgId, timeEntries.orgId),
        eq(milestones.projectId, timeEntries.projectId),
        eq(milestones.id, timeEntries.milestoneId),
      ),
    )
    .where(where)
    .orderBy(desc(timeEntries.entryDate), desc(timeEntries.id))
    .limit(input.pageSize)
    .offset((input.page - 1) * input.pageSize);
  return { entries, ...(await collectTotals(tx, where)) };
}

/** Reports project totals to managers and personal unbilled time to members. */
export async function getTimeProjectBurn(
  tx: TransactionScope,
  actor: TimeActor,
  projectId: string,
) {
  const project = await requireTimeProject(tx, actor, projectId);
  const { totals } = await collectTotals(
    tx,
    and(entryScope(tx, actor), eq(timeEntries.projectId, project.id)),
  );
  const projectMilestones = await tx
    .select({ id: milestones.id, name: milestones.title })
    .from(milestones)
    .where(
      and(
        eq(milestones.orgId, actor.orgId),
        eq(milestones.projectId, project.id),
      ),
    )
    .orderBy(asc(milestones.order), asc(milestones.id));
  return {
    projectName: project.name,
    budgetMinutes: actor.role === "member" ? null : project.budgetMinutes,
    milestones: projectMilestones,
    ...totals,
  };
}
