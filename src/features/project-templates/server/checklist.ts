import { and, eq, exists, gt, ne, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { withRLS } from "@/db/createDrizzleClient";
import type { SessionContext, TransactionScope } from "@/db/rls";
import {
  clients,
  onboardingChecklistItems as items,
  projects,
} from "@/db/schema";
import {
  actionUrl,
  type createChecklistInput,
  type updateChecklistInput,
} from "../schemas";
import { pageSize, paginate } from "./workspace";

async function projectClient(
  tx: TransactionScope,
  ctx: SessionContext,
  projectId: string,
) {
  const [project] = await tx
    .select({ clientId: projects.clientId })
    .from(projects)
    .innerJoin(
      clients,
      and(eq(clients.orgId, projects.orgId), eq(clients.id, projects.clientId)),
    )
    .where(and(eq(projects.orgId, ctx.orgId), eq(projects.id, projectId)));
  if (!project)
    throw new TRPCError({ code: "NOT_FOUND", message: "Project not found." });
  return project.clientId;
}

function checklistScope(
  ctx: SessionContext,
  projectId: string,
  clientId: string,
) {
  return and(
    eq(items.orgId, ctx.orgId),
    eq(items.projectId, projectId),
    eq(items.clientId, clientId),
  );
}

function missingItem() {
  return new TRPCError({
    code: "NOT_FOUND",
    message: "Checklist item not found.",
  });
}

/** List a project checklist after validating team access to the project and client. */
export async function listChecklist(
  ctx: SessionContext,
  projectId: string,
  cursor?: string,
) {
  return withRLS(ctx, async (tx) => {
    const clientId = await projectClient(tx, ctx, projectId);
    return paginate(
      await tx
        .select()
        .from(items)
        .where(
          and(
            checklistScope(ctx, projectId, clientId),
            cursor ? gt(items.id, cursor) : undefined,
          ),
        )
        .orderBy(items.id)
        .limit(pageSize + 1),
    );
  });
}

/** Add a pending checklist item to an accessible project. */
export async function createChecklistItem(
  ctx: SessionContext,
  input: z.output<typeof createChecklistInput>,
) {
  return withRLS(ctx, async (tx) => {
    const clientId = await projectClient(tx, ctx, input.projectId);
    const [row] = await tx
      .insert(items)
      .values({ ...input, clientId, orgId: ctx.orgId })
      .onConflictDoNothing({
        target: [items.orgId, items.projectId, items.itemKey],
      })
      .returning();
    if (!row)
      throw new TRPCError({
        code: "CONFLICT",
        message: "That checklist key is already in use.",
      });
    return row;
  });
}

/** Update a checklist item using the project and client pair verified by the server. */
export async function updateChecklistItem(
  ctx: SessionContext,
  input: z.output<typeof updateChecklistInput>,
) {
  const { projectId, id, status, ...fields } = input;
  return withRLS(ctx, async (tx) => {
    const clientId = await projectClient(tx, ctx, projectId);
    const [row] = await tx
      .update(items)
      .set({
        ...fields,
        actionUrl: fields.actionUrl ?? null,
        description: fields.description ?? null,
        status,
        updatedAt: new Date(),
        completedAt:
          status === "completed"
            ? sql`coalesce(${items.completedAt}, statement_timestamp())`
            : null,
        completedBy:
          status === "completed"
            ? sql`case when ${items.status} = 'completed' then ${items.completedBy} else ${ctx.userId}::uuid end`
            : null,
      })
      .where(and(checklistScope(ctx, projectId, clientId), eq(items.id, id)))
      .returning();
    if (!row) throw missingItem();
    return row;
  });
}

/** Remove an item from an accessible project checklist. */
export async function removeChecklistItem(
  ctx: SessionContext,
  projectId: string,
  id: string,
) {
  return withRLS(ctx, async (tx) => {
    const clientId = await projectClient(tx, ctx, projectId);
    const [row] = await tx
      .delete(items)
      .where(and(checklistScope(ctx, projectId, clientId), eq(items.id, id)))
      .returning({ id: items.id });
    if (!row) throw missingItem();
    return row;
  });
}

const itemProject = and(
  eq(projects.orgId, items.orgId),
  eq(projects.id, items.projectId),
  eq(projects.clientId, items.clientId),
);
const itemClient = and(
  eq(clients.orgId, items.orgId),
  eq(clients.id, items.clientId),
);

function activeClient(userId: string) {
  return and(
    eq(clients.userId, userId),
    eq(clients.status, "active"),
    ne(clients.lifecycleStatus, "archived"),
  );
}

/** List only checklist items tied to this user's active, non-archived client record. */
export async function myChecklist(ctx: SessionContext, cursor?: string) {
  return withRLS(ctx, async (tx) => {
    const scope = and(eq(items.orgId, ctx.orgId), activeClient(ctx.userId));
    const rows = tx
      .select({
        id: items.id,
        projectId: items.projectId,
        projectName: projects.name,
        title: items.title,
        description: items.description,
        status: items.status,
        required: items.required,
        actionUrl: items.actionUrl,
        sortOrder: items.sortOrder,
        requiredTotal:
          sql<number>`(count(*) filter (where ${items.required} and ${items.status} <> 'skipped') over ())::int`.as(
            "required_total",
          ),
        requiredCompleted:
          sql<number>`(count(*) filter (where ${items.required} and ${items.status} = 'completed') over ())::int`.as(
            "required_completed",
          ),
      })
      .from(items)
      .innerJoin(projects, itemProject)
      .innerJoin(clients, itemClient)
      .where(scope)
      .as("client_checklist");
    const page = paginate(
      await tx
        .select()
        .from(rows)
        .where(cursor ? gt(rows.id, cursor) : undefined)
        .orderBy(rows.id)
        .limit(pageSize + 1),
    );
    return {
      ...page,
      items: page.items.map((item) => ({
        id: item.id,
        projectId: item.projectId,
        projectName: item.projectName,
        title: item.title,
        description: item.description,
        status: item.status,
        required: item.required,
        actionUrl: actionUrl.safeParse(item.actionUrl).data ?? null,
        sortOrder: item.sortOrder,
      })),
      requiredTotal: page.items[0]?.requiredTotal ?? 0,
      requiredCompleted: page.items[0]?.requiredCompleted ?? 0,
    };
  });
}

/** Complete exactly one pending item owned by the signed-in client. */
export async function completeChecklistItem(ctx: SessionContext, id: string) {
  return withRLS(ctx, async (tx) => {
    const ownedProject = tx
      .select({ id: projects.id })
      .from(projects)
      .innerJoin(
        clients,
        and(
          eq(clients.orgId, projects.orgId),
          eq(clients.id, projects.clientId),
        ),
      )
      .where(and(itemProject, activeClient(ctx.userId)));
    const scope = and(
      eq(items.id, id),
      eq(items.orgId, ctx.orgId),
      exists(ownedProject),
    );

    // The Phase 13 trigger checks this transition and supplies the final timestamps.
    const [updated] = await tx
      .update(items)
      .set({
        status: "completed",
        completedAt: new Date(),
        completedBy: ctx.userId,
      })
      .where(and(scope, eq(items.status, "pending")))
      .returning({
        id: items.id,
        status: items.status,
        completedAt: items.completedAt,
      });
    if (updated) return updated;

    const [existing] = await tx
      .select({ id: items.id })
      .from(items)
      .where(scope);
    if (!existing) throw missingItem();
    throw new TRPCError({
      code: "CONFLICT",
      message:
        "This checklist item is no longer pending. Refresh to see its status.",
    });
  });
}
