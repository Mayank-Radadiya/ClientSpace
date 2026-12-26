import { and, count, eq, gt, ne, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { withRLS } from "@/db/createDrizzleClient";
import type { SessionContext, TransactionScope } from "@/db/rls";
import {
  clients,
  folders,
  milestones,
  onboardingChecklistItems,
  organizations,
  planLimits,
  projects,
  projectTemplates,
} from "@/db/schema";
import { getActiveOrgRole } from "@/db/tenantReferences";
import {
  blueprintSchema,
  defaultChecklist,
  type instantiateInput,
} from "../schemas";
import { pageSize, paginate } from "./workspace";

type TemplateFields = Pick<
  typeof projectTemplates.$inferInsert,
  "name" | "description" | "milestonesJson" | "foldersJson" | "checklistJson"
>;

/** List templates visible in the current team workspace. */
export async function listTemplates(ctx: SessionContext, cursor?: string) {
  return withRLS(ctx, async (tx) =>
    paginate(
      await tx
        .select()
        .from(projectTemplates)
        .where(
          and(
            eq(projectTemplates.orgId, ctx.orgId),
            cursor ? gt(projectTemplates.id, cursor) : undefined,
          ),
        )
        .orderBy(projectTemplates.id)
        .limit(pageSize + 1),
    ),
  );
}

/** Search active non-archived clients for project instantiation. */
export async function listTemplateClients(
  ctx: SessionContext,
  search: string,
  cursor?: string,
) {
  const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
  return withRLS(ctx, async (tx) =>
    paginate(
      await tx
        .select({
          id: clients.id,
          name: sql<string>`coalesce(nullif(${clients.companyName}, ''), nullif(${clients.contactName}, ''), ${clients.email})`,
        })
        .from(clients)
        .where(
          and(
            eq(clients.orgId, ctx.orgId),
            eq(clients.status, "active"),
            ne(clients.lifecycleStatus, "archived"),
            cursor ? gt(clients.id, cursor) : undefined,
            search
              ? sql`coalesce(nullif(${clients.companyName}, ''), nullif(${clients.contactName}, ''), ${clients.email}) ilike ${pattern}`
              : undefined,
          ),
        )
        .orderBy(clients.id)
        .limit(pageSize + 1),
    ),
  );
}

/** Insert a template with workspace and creator identifiers from the session. */
export async function createTemplate(
  ctx: SessionContext,
  fields: TemplateFields,
) {
  return withRLS(ctx, async (tx) => {
    const [row] = await tx
      .insert(projectTemplates)
      .values({ ...fields, orgId: ctx.orgId, createdBy: ctx.userId })
      .returning();
    if (!row) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    return row;
  });
}

function templateScope(ctx: SessionContext, id: string) {
  return and(
    eq(projectTemplates.orgId, ctx.orgId),
    eq(projectTemplates.id, id),
  );
}

function templateNotFound() {
  return new TRPCError({
    code: "NOT_FOUND",
    message: "Project template not found.",
  });
}

/** Replace the editable fields on a template in this workspace. */
export async function updateTemplate(
  ctx: SessionContext,
  id: string,
  fields: TemplateFields,
) {
  return withRLS(ctx, async (tx) => {
    const [row] = await tx
      .update(projectTemplates)
      .set({
        ...fields,
        description: fields.description ?? null,
        updatedAt: new Date(),
      })
      .where(templateScope(ctx, id))
      .returning();
    if (!row) throw templateNotFound();
    return row;
  });
}

/** Delete a template in the selected workspace. */
export async function removeTemplate(ctx: SessionContext, id: string) {
  return withRLS(ctx, async (tx) => {
    const [row] = await tx
      .delete(projectTemplates)
      .where(templateScope(ctx, id))
      .returning({ id: projectTemplates.id });
    if (!row) throw templateNotFound();
    return row;
  });
}

async function checkProjectQuota(tx: TransactionScope, orgId: string) {
  // Serialize quota checks across template instantiations in this workspace.
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`project-templates:${orgId}`}, 0))`,
  );
  const [plan] = await tx
    .select({ limit: planLimits.maxProjects })
    .from(organizations)
    .innerJoin(planLimits, eq(organizations.plan, planLimits.plan))
    .where(eq(organizations.id, orgId));
  if (!plan || plan.limit <= 0) return;
  const [usage] = await tx
    .select({ count: count() })
    .from(projects)
    .where(eq(projects.orgId, orgId));
  if (usage && usage.count >= plan.limit) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "This workspace has reached its project limit.",
    });
  }
}

/** Materialize a project and its blueprint in one RLS transaction. */
export async function instantiateProjectFromTemplate(
  ctx: SessionContext,
  input: z.output<typeof instantiateInput>,
) {
  return withRLS(ctx, async (tx) => {
    const { orgId } = ctx;
    const role = await getActiveOrgRole(tx, ctx);
    if (role !== "owner" && role !== "admin")
      throw new TRPCError({ code: "FORBIDDEN" });

    const [template] = await tx
      .select()
      .from(projectTemplates)
      .where(templateScope(ctx, input.templateId))
      .for("share");
    if (!template) throw templateNotFound();
    const blueprint = blueprintSchema.safeParse({
      milestonesJson: template.milestonesJson,
      foldersJson: template.foldersJson,
      checklistJson: template.checklistJson,
    });
    if (!blueprint.success) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message:
          "Edit the template to fix invalid blueprint fields before creating a project.",
      });
    }
    const [client] = await tx
      .select({ id: clients.id })
      .from(clients)
      .where(
        and(
          eq(clients.orgId, orgId),
          eq(clients.id, input.clientId),
          eq(clients.status, "active"),
          ne(clients.lifecycleStatus, "archived"),
        ),
      )
      .for("share");
    if (!client)
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "Choose an active client in this workspace.",
      });

    await checkProjectQuota(tx, orgId);
    const [project] = await tx
      .insert(projects)
      .values({
        orgId,
        clientId: client.id,
        name: input.name ?? template.name,
        description: template.description ?? "",
        deadline: input.deadline,
      })
      .returning({ id: projects.id });
    if (!project) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

    const { milestonesJson, foldersJson, checklistJson } = blueprint.data;
    if (milestonesJson.length) {
      await tx.insert(milestones).values(
        milestonesJson.map((entry, order) => ({
          ...entry,
          orgId,
          projectId: project.id,
          order,
        })),
      );
    }
    if (foldersJson.length) {
      await tx
        .insert(folders)
        .values(
          foldersJson.map((name) => ({ orgId, projectId: project.id, name })),
        );
    }
    const items = checklistJson.length
      ? checklistJson
      : defaultChecklist.map((item) =>
          item.itemKey === "assets"
            ? { ...item, actionUrl: `/portal/projects/${project.id}/files` }
            : item,
        );
    await tx.insert(onboardingChecklistItems).values(
      items.map((item, sortOrder) => ({
        ...item,
        orgId,
        projectId: project.id,
        clientId: client.id,
        sortOrder,
      })),
    );
    return project;
  });
}
