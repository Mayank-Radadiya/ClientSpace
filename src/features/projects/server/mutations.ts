import { withRLS, withSystemRLS } from "@/db/createDrizzleClient";
import { and, count, eq, exists, inArray, max, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import type { SessionContext, TransactionScope } from "@/db/rls";
import {
  findOrgClient,
  findOrgProject,
  getActiveOrgRole,
} from "@/db/tenantReferences";
import {
  onboardingChecklistItems,
  organizations,
  orgMemberships,
  planLimits,
  projectMembers,
  projects,
  users,
} from "@/db/schema";
import { projectDateOrderMessage } from "../schemas";
import { revalidateProjectCache } from "./cache";
import { assertProjectCanBeDeleted } from "./project-delete-guards";

export class ProjectQuotaExceeded extends TRPCError {
  constructor() {
    super({
      code: "FORBIDDEN",
      message: "This workspace has reached its project limit.",
    });
  }
}

export class ProjectChecklistReassignmentConflict extends TRPCError {
  constructor() {
    super({
      code: "CONFLICT",
      message:
        "Handle this project's onboarding checklist before changing its client.",
    });
  }
}

/** Serialize project creation in this workspace and enforce its plan cap. */
export async function assertProjectQuota(
  tx: TransactionScope,
  ctx: SessionContext,
) {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`project-creation:${ctx.orgId}`}, 0))`,
  );
  // An ungrouped aggregate always yields one row. NULL means no visible
  // catalog entry, distinct from an explicitly uncapped workspace.
  const [plan] = await tx
    .select({ limit: max(planLimits.maxProjects) })
    .from(organizations)
    .innerJoin(planLimits, eq(organizations.plan, planLimits.plan))
    .where(eq(organizations.id, ctx.orgId));
  if (plan?.limit === null) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Workspace plan limits are unavailable.",
    });
  }
  if (!plan || plan.limit <= 0) return;

  const role = await getActiveOrgRole(tx, ctx);
  if (role !== "owner" && role !== "admin" && role !== "member") {
    throw new TRPCError({ code: "FORBIDDEN" });
  }
  const countWorkspaceProjects = async (scope: TransactionScope) => {
    const [usage] = await scope
      .select({ total: count() })
      .from(projects)
      .where(eq(projects.orgId, ctx.orgId));
    return usage?.total ?? 0;
  };

  // Member RLS hides unassigned projects; only the workspace aggregate needs elevated access.
  const usage =
    role === "member"
      ? await tx.transaction(async (read) => {
          await read.execute(sql`SET LOCAL ROLE service_role`);
          const total = await countWorkspaceProjects(read);
          await read.execute(sql`SET LOCAL ROLE authenticated`);
          return total;
        })
      : await countWorkspaceProjects(tx);
  if (usage >= plan.limit) throw new ProjectQuotaExceeded();
}

/**
 * Inserts a new project into the database with explicit column mapping.
 */
export async function createProject(
  ctx: { orgId: string; userId: string },
  input: {
    clientId: string;
    name: string;
    description: string;
    status:
      | "not_started"
      | "in_progress"
      | "review"
      | "completed"
      | "on_hold"
      | "archived";
    priority: "low" | "medium" | "high" | "urgent";
    startDate?: Date | null;
    deadline: Date;
    budget?: number | null;
    tags?: string[];
  },
) {
  const { orgId } = ctx;
  const project = await withRLS(ctx, async (tx) => {
    if (!(await findOrgClient(tx, orgId, input.clientId))) {
      throw new Error("Client not found in this organization.");
    }

    await assertProjectQuota(tx, ctx);

    const toDateString = (date: Date): string => {
      return date.toISOString().split("T")[0]!;
    };

    const [newProject] = await tx
      .insert(projects)
      .values({
        orgId,
        clientId: input.clientId,
        name: input.name,
        description: input.description,
        status: input.status,
        priority: input.priority,
        startDate: input.startDate ? toDateString(input.startDate) : null,
        deadline: toDateString(input.deadline),
        budget: input.budget ?? null,
        tags: input.tags ?? [],
      })
      .returning({
        id: projects.id,
        orgId: projects.orgId,
        clientId: projects.clientId,
        name: projects.name,
        description: projects.description,
        status: projects.status,
        priority: projects.priority,
        startDate: projects.startDate,
        deadline: projects.deadline,
        budget: projects.budget,
        tags: projects.tags,
        createdAt: projects.createdAt,
        updatedAt: projects.updatedAt,
      });

    if (!newProject) {
      throw new Error("Failed to insert new project.");
    }
    return newProject;
  });
  revalidateProjectCache(orgId, project.id);
  return project;
}

export class ProjectStatusForbidden extends Error {
  constructor() {
    super("Only owners and admins can complete, archive, or restore projects.");
  }
}

export class ProjectDateOrderError extends TRPCError {
  constructor() {
    super({ code: "BAD_REQUEST", message: projectDateOrderMessage });
  }
}

/**
 * Updates a project and reports whether it transitioned to completed.
 */
export async function updateProject(
  ctx: { orgId: string; userId: string; role: string },
  projectId: string,
  input: {
    name?: string;
    description?: string;
    clientId?: string;
    status?:
      | "not_started"
      | "in_progress"
      | "review"
      | "completed"
      | "on_hold"
      | "archived";
    priority?: "low" | "medium" | "high" | "urgent";
    startDate?: Date | null;
    deadline?: Date;
    budget?: number | null;
    tags?: string[];
  },
) {
  const { orgId } = ctx;
  const { updatedProject, completed } = await withRLS(ctx, async (db) => {
    const scope = and(eq(projects.id, projectId), eq(projects.orgId, orgId));
    const toDateString = (date: Date) => date.toISOString().slice(0, 10);
    const changesDates =
      input.startDate !== undefined || input.deadline !== undefined;
    let completed = false;
    if (
      changesDates ||
      input.clientId !== undefined ||
      input.status === "completed" ||
      (ctx.role === "member" && input.status !== undefined)
    ) {
      const [current] = await db
        .select({
          status: projects.status,
          clientId: projects.clientId,
          startDate: projects.startDate,
          deadline: projects.deadline,
        })
        .from(projects)
        .where(scope)
        .for("update");
      if (!current) throw new Error("Project not found or update failed.");
      if (
        ctx.role === "member" &&
        input.status !== undefined &&
        current.status !== input.status &&
        (current.status === "archived" ||
          input.status === "completed" ||
          input.status === "archived")
      )
        throw new ProjectStatusForbidden();
      completed =
        input.status === "completed" && current.status !== "completed";

      if (changesDates) {
        const start =
          input.startDate === undefined
            ? current.startDate
            : input.startDate && toDateString(input.startDate);
        const deadline = input.deadline
          ? toDateString(input.deadline)
          : current.deadline;
        if (start && start > deadline) throw new ProjectDateOrderError();
      }

      if (input.clientId !== undefined && input.clientId !== current.clientId) {
        const [checklistItem] = await db
          .select({ id: onboardingChecklistItems.id })
          .from(onboardingChecklistItems)
          .where(
            and(
              eq(onboardingChecklistItems.orgId, orgId),
              eq(onboardingChecklistItems.projectId, projectId),
            ),
          )
          .limit(1);
        if (checklistItem) throw new ProjectChecklistReassignmentConflict();
      }
    }

    if (input.clientId && !(await findOrgClient(db, orgId, input.clientId))) {
      throw new Error("Client not found in this organization.");
    }

    const updateValues: Partial<typeof projects.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (input.name !== undefined) updateValues.name = input.name;
    if (input.description !== undefined)
      updateValues.description = input.description;
    if (input.clientId !== undefined) updateValues.clientId = input.clientId;
    if (input.status !== undefined) updateValues.status = input.status;
    if (input.priority !== undefined) updateValues.priority = input.priority;
    if (input.startDate !== undefined) {
      updateValues.startDate = input.startDate
        ? toDateString(input.startDate)
        : null;
    }
    if (input.deadline !== undefined) {
      updateValues.deadline = toDateString(input.deadline);
    }
    if (input.budget !== undefined) updateValues.budget = input.budget;
    if (input.tags !== undefined) updateValues.tags = input.tags;

    const [updated] = await db
      .update(projects)
      .set(updateValues)
      .where(scope)
      .returning({
        id: projects.id,
        orgId: projects.orgId,
        clientId: projects.clientId,
        name: projects.name,
        description: projects.description,
        status: projects.status,
        priority: projects.priority,
        startDate: projects.startDate,
        deadline: projects.deadline,
        budget: projects.budget,
        tags: projects.tags,
        createdAt: projects.createdAt,
        updatedAt: projects.updatedAt,
      });

    if (!updated) {
      throw new Error("Project not found or update failed.");
    }
    return { updatedProject: updated, completed };
  });
  revalidateProjectCache(orgId, projectId);
  return { updatedProject, completed };
}

/** Delete the project and expire its list and detail snapshots after commit. */
export async function deleteProject(
  ctx: { orgId: string; userId: string },
  projectId: string,
) {
  // Authenticated users have no DELETE policy. Authorize and lock the project
  // before inspecting its links, then recheck the role on the delete itself.
  const deleted = await withSystemRLS(async (tx) => {
    const authorizedProject = and(
      eq(projects.id, projectId),
      eq(projects.orgId, ctx.orgId),
      exists(
        tx
          .select({ userId: orgMemberships.userId })
          .from(orgMemberships)
          .where(
            and(
              eq(orgMemberships.orgId, projects.orgId),
              eq(orgMemberships.userId, ctx.userId),
              inArray(orgMemberships.role, ["owner", "admin"]),
            ),
          ),
      ),
    );
    const [project] = await tx
      .select({ id: projects.id })
      .from(projects)
      .where(authorizedProject)
      .for("update");
    if (!project) throw new Error("Project not found or delete failed.");

    await assertProjectCanBeDeleted(tx, projectId, ctx.orgId);
    const [row] = await tx
      .delete(projects)
      .where(authorizedProject)
      .returning({ id: projects.id });
    if (!row) throw new Error("Project not found or delete failed.");
    return row;
  });
  revalidateProjectCache(ctx.orgId, deleted.id);
  return deleted;
}

/**
 * Adds an existing org member to a project by their email address.
 * Throws descriptive errors for: user not found, not in org, already a member.
 */
export async function addProjectMember(
  ctx: { orgId: string; userId: string; role: string },
  projectId: string,
  email: string,
) {
  if (ctx.role !== "owner" && ctx.role !== "admin") {
    throw new Error("Only owners and admins can add project members.");
  }

  return withSystemRLS(async (tx) => {
    // The regular user role cannot see another user's profile or membership.
    const actor = await tx.query.orgMemberships.findFirst({
      where: and(
        eq(orgMemberships.orgId, ctx.orgId),
        eq(orgMemberships.userId, ctx.userId),
        inArray(orgMemberships.role, ["owner", "admin"]),
      ),
      columns: { userId: true },
    });
    if (!actor || !(await findOrgProject(tx, ctx.orgId, projectId))) {
      throw new Error("Project not found in this organization.");
    }

    const [user] = await tx
      .select({ id: users.id, email: users.email })
      .from(orgMemberships)
      .innerJoin(users, eq(users.id, orgMemberships.userId))
      .where(
        and(
          eq(orgMemberships.orgId, ctx.orgId),
          inArray(orgMemberships.role, ["owner", "admin", "member"]),
          eq(users.email, email.toLowerCase().trim()),
        ),
      )
      .limit(1);

    if (!user)
      throw new Error("That user is not a team member of your organisation.");

    const [added] = await tx
      .insert(projectMembers)
      .values({ projectId, userId: user.id })
      .onConflictDoNothing()
      .returning({ userId: projectMembers.userId });
    if (!added)
      throw new Error("That person is already a member of this project.");

    return { userId: user.id, email: user.email };
  });
}
