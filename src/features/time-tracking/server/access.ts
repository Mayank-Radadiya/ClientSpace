import { TRPCError } from "@trpc/server";
import { and, eq, exists, isNull } from "drizzle-orm";
import { withRLS } from "@/db/createDrizzleClient";
import type { TransactionScope } from "@/db/rls";
import { milestones, projectMembers, projects, timeEntries } from "@/db/schema";
import type { TRPCContext } from "@/lib/trpc/init";

export type TimeActor = Pick<TRPCContext, "orgId" | "userId"> & {
  role: "owner" | "admin" | "member";
};

/** Keys browser queries to the session that is allowed to render their results. */
export function timeQueryScope(
  ctx: Pick<TRPCContext, "orgId" | "userId" | "role">,
) {
  return `${ctx.orgId}/${ctx.userId}/${ctx.role}`;
}

/** Rejects a browser query issued by a page for a previous workspace or role. */
export function verifyTimeQueryScope(actor: TimeActor, scope?: string) {
  if (scope !== undefined && scope !== timeQueryScope(actor)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Your workspace session changed. Refresh this page.",
    });
  }
}

/** Enforces the time-tracking role before any data access. */
export function requireTimeActor(ctx: TRPCContext): TimeActor {
  const { role, userId, orgId } = ctx;
  if (role !== "owner" && role !== "admin" && role !== "member") {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Time tracking is available to team members only.",
    });
  }
  return { role, orgId, userId };
}

/** Requires permission to manage project budgets and draft invoices. */
export function requireTimeManager(actor: TimeActor) {
  if (actor.role === "member") {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Only owners and admins can manage time budgets and invoices.",
    });
  }
}

/** Runs the operation under the active workspace's database role and sanitizes database errors. */
export async function withTimeTransaction<T>(
  actor: TimeActor,
  run: (tx: TransactionScope) => Promise<T>,
) {
  try {
    return await withRLS(actor, run);
  } catch (error) {
    if (error instanceof TRPCError) throw error;
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message:
        "Time tracking could not complete the request. Please try again.",
      cause: error,
    });
  }
}

function assignedTo(
  tx: TransactionScope,
  actor: TimeActor,
  projectId: typeof projects.id | typeof timeEntries.projectId,
) {
  return exists(
    tx
      .select({ userId: projectMembers.userId })
      .from(projectMembers)
      .where(
        and(
          eq(projectMembers.projectId, projectId),
          eq(projectMembers.userId, actor.userId),
        ),
      ),
  );
}

/** Scopes project reads to the active organization and the member's assignments. */
export function projectScope(tx: TransactionScope, actor: TimeActor) {
  return and(
    eq(projects.orgId, actor.orgId),
    actor.role === "member" ? assignedTo(tx, actor, projects.id) : undefined,
  );
}

/** Scopes member reads and writes to owned, unbilled entries on assigned projects. */
export function entryScope(tx: TransactionScope, actor: TimeActor) {
  return and(
    eq(timeEntries.orgId, actor.orgId),
    actor.role === "member"
      ? and(
          eq(timeEntries.userId, actor.userId),
          isNull(timeEntries.billedInvoiceId),
          assignedTo(tx, actor, timeEntries.projectId),
        )
      : undefined,
  );
}

/** Looks up an accessible project, optionally holding its client reference stable for billing. */
export async function requireTimeProject(
  tx: TransactionScope,
  actor: TimeActor,
  projectId: string,
  lock = false,
) {
  const query = tx
    .select({
      id: projects.id,
      name: projects.name,
      clientId: projects.clientId,
      budgetMinutes: projects.budgetMinutes,
    })
    .from(projects)
    .where(and(projectScope(tx, actor), eq(projects.id, projectId)));
  const [project] = await (lock ? query.for("share") : query);
  if (!project)
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Project not found in your workspace.",
    });
  return project;
}

/** Rejects milestone references outside the selected project and organization. */
export async function requireTimeMilestone(
  tx: TransactionScope,
  actor: TimeActor,
  projectId: string,
  milestoneId: string,
) {
  const [milestone] = await tx
    .select({ id: milestones.id })
    .from(milestones)
    .where(
      and(
        eq(milestones.orgId, actor.orgId),
        eq(milestones.projectId, projectId),
        eq(milestones.id, milestoneId),
      ),
    );
  if (!milestone) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Milestone not found on this project.",
    });
  }
}
