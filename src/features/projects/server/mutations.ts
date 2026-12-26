import { withRLS, withSystemRLS } from "@/db/createDrizzleClient";
import { and, eq, exists, inArray } from "drizzle-orm";
import { findOrgClient, findOrgProject } from "@/db/tenantReferences";
import { projects, projectMembers, orgMemberships, users } from "@/db/schema";
import { revalidateProjectCache } from "./cache";
import { assertProjectCanBeDeleted } from "./project-delete-guards";
// eslint-disable-next-line boundaries/element-types -- Project completion triggers CSAT delivery after commit.
import { sendSurveyAfterCompletion } from "@/features/csat/server/send-survey";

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

/**
 * Updates an existing project in the database and returns the modified record.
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
    let completed = false;
    if (
      input.status === "completed" ||
      (ctx.role === "member" && input.status !== undefined)
    ) {
      const [current] = await db
        .select({ status: projects.status })
        .from(projects)
        .where(scope)
        .for("update");
      if (!current) throw new Error("Project not found or update failed.");
      if (
        ctx.role === "member" &&
        current.status !== input.status &&
        (current.status === "archived" ||
          input.status === "completed" ||
          input.status === "archived")
      )
        throw new ProjectStatusForbidden();
      completed =
        input.status === "completed" && current.status !== "completed";
    }

    if (input.clientId && !(await findOrgClient(db, orgId, input.clientId))) {
      throw new Error("Client not found in this organization.");
    }

    const toDateString = (date: Date): string => {
      return date.toISOString().split("T")[0]!;
    };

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
  if (completed) await sendSurveyAfterCompletion(ctx, projectId);
  return updatedProject;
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
