import { TRPCError } from "@trpc/server";
import { and, asc, eq, ilike, or } from "drizzle-orm";
import { headers } from "next/headers";
import { withRLS } from "@/db/createDrizzleClient";
import {
  clients,
  contractClauses,
  contractTemplates,
  projects,
} from "@/db/schema";
import { getActiveOrgId } from "@/lib/auth/orgSwitcher";
import { createTRPCRouter, protectedProcedure } from "@/lib/trpc/init";
import { prepareLibraryHtml, renderTemplate } from "../lib/merge-variables";
import {
  libraryHtmlLengthMessage,
  maxLibraryHtmlLength,
} from "../lib/variables";
import {
  activeClientWhere,
  createDraft,
  getMergeRecords,
  isLibraryManager,
  mergeValues,
  requireTemplate,
} from "./draft";
import {
  clauseInput,
  draftInput,
  pageInput,
  previewInput,
  projectsInput,
  recordInput,
  supportedCurrencies,
  templateInput,
  updateClauseInput,
  updateTemplateInput,
} from "./inputs";
import { limitLibraryMutation } from "./rate-limit";

const libraryProcedure = protectedProcedure.use(async ({ ctx, next }) => {
  // The shared context can fall back for other routes. Reject a stale explicit
  // workspace here before reading or writing in another organization.
  const explicitOrg =
    (await headers()).get("x-org-id") ?? (await getActiveOrgId());
  if (explicitOrg !== undefined && explicitOrg !== ctx.orgId) {
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "Choose a workspace you can access.",
    });
  }
  if (!isLibraryManager(ctx.role) && ctx.role !== "member") {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "The contract library is available to your workspace team.",
    });
  }

  const result = await next();
  if (!result.ok && result.error.code === "INTERNAL_SERVER_ERROR") {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message:
        "The contract library could not complete this request. Try again.",
    });
  }
  return result;
});

const managerProcedure = libraryProcedure.use(async ({ ctx, next }) => {
  if (!isLibraryManager(ctx.role)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Only workspace owners and admins can make changes.",
    });
  }
  await limitLibraryMutation(ctx.userId);
  return next();
});

const pageSize = 30;
function page<T>(rows: T[], offset: number) {
  return {
    items: rows.slice(0, pageSize),
    nextOffset: rows.length > pageSize ? offset + pageSize : null,
  };
}

function searchPattern(search: string) {
  return `%${search.replace(/[\\%_]/g, "\\$&")}%`;
}

function missing(entity: "Template" | "Clause") {
  return new TRPCError({ code: "NOT_FOUND", message: `${entity} not found.` });
}

function validateSource(source: string) {
  const prepared = prepareLibraryHtml(source);
  if (prepared.html.length > maxLibraryHtmlLength) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: libraryHtmlLengthMessage,
    });
  }
  if (!prepared.html.trim()) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Add contract text before saving.",
    });
  }
  return prepared;
}

/** Manage the active workspace's reusable contract content and draft creation. */
export const contractTemplatesRouter = createTRPCRouter({
  listTemplates: libraryProcedure.input(pageInput).query(({ ctx, input }) =>
    withRLS(ctx, async (tx) => {
      const rows = await tx
        .select({
          id: contractTemplates.id,
          name: contractTemplates.name,
          description: contractTemplates.description,
        })
        .from(contractTemplates)
        .where(
          and(
            eq(contractTemplates.orgId, ctx.orgId),
            input.search
              ? ilike(contractTemplates.name, searchPattern(input.search))
              : undefined,
          ),
        )
        .orderBy(asc(contractTemplates.name), asc(contractTemplates.id))
        .offset(input.offset)
        .limit(pageSize + 1);
      return {
        ...page(rows, input.offset),
        canManage: isLibraryManager(ctx.role),
      };
    }),
  ),

  listClauses: libraryProcedure.input(pageInput).query(({ ctx, input }) =>
    withRLS(ctx, async (tx) => {
      const pattern = searchPattern(input.search);
      const rows = await tx
        .select({
          id: contractClauses.id,
          title: contractClauses.title,
          category: contractClauses.category,
        })
        .from(contractClauses)
        .where(
          and(
            eq(contractClauses.orgId, ctx.orgId),
            input.search
              ? or(
                  ilike(contractClauses.title, pattern),
                  ilike(contractClauses.category, pattern),
                )
              : undefined,
          ),
        )
        .orderBy(
          asc(contractClauses.category),
          asc(contractClauses.title),
          asc(contractClauses.id),
        )
        .offset(input.offset)
        .limit(pageSize + 1);
      return {
        ...page(rows, input.offset),
        canManage: isLibraryManager(ctx.role),
      };
    }),
  ),

  getTemplate: libraryProcedure.input(recordInput).query(({ ctx, input }) =>
    withRLS(ctx, async (tx) => {
      const { bodyHtml, ...record } = await requireTemplate(
        tx,
        ctx.orgId,
        input.id,
      );
      const prepared = prepareLibraryHtml(bodyHtml);
      return {
        ...record,
        bodyHtml: prepared.html,
        variables: prepared.variables,
      };
    }),
  ),

  getClause: libraryProcedure.input(recordInput).query(({ ctx, input }) =>
    withRLS(ctx, async (tx) => {
      const [record] = await tx
        .select({
          id: contractClauses.id,
          title: contractClauses.title,
          category: contractClauses.category,
          bodyHtml: contractClauses.bodyHtml,
        })
        .from(contractClauses)
        .where(
          and(
            eq(contractClauses.orgId, ctx.orgId),
            eq(contractClauses.id, input.id),
          ),
        );
      if (!record) throw missing("Clause");
      return { ...record, bodyHtml: prepareLibraryHtml(record.bodyHtml).html };
    }),
  ),

  listClients: libraryProcedure.input(pageInput).query(({ ctx, input }) =>
    withRLS(ctx, async (tx) => {
      const pattern = searchPattern(input.search);
      const rows = await tx
        .select({
          id: clients.id,
          companyName: clients.companyName,
          contactName: clients.contactName,
          email: clients.email,
        })
        .from(clients)
        .where(
          and(
            activeClientWhere(ctx.orgId),
            input.search
              ? or(
                  ilike(clients.companyName, pattern),
                  ilike(clients.contactName, pattern),
                  ilike(clients.email, pattern),
                )
              : undefined,
          ),
        )
        .orderBy(asc(clients.companyName), asc(clients.email), asc(clients.id))
        .offset(input.offset)
        .limit(pageSize + 1);
      return { ...page(rows, input.offset), currencies: supportedCurrencies };
    }),
  ),

  listProjects: libraryProcedure.input(projectsInput).query(({ ctx, input }) =>
    withRLS(ctx, async (tx) => {
      await getMergeRecords(tx, ctx.orgId, input);
      const rows = await tx
        .select({ id: projects.id, name: projects.name })
        .from(projects)
        .where(
          and(
            eq(projects.orgId, ctx.orgId),
            eq(projects.clientId, input.clientId),
            input.search
              ? ilike(projects.name, searchPattern(input.search))
              : undefined,
          ),
        )
        .orderBy(asc(projects.name), asc(projects.id))
        .offset(input.offset)
        .limit(pageSize + 1);
      return page(rows, input.offset);
    }),
  ),

  preview: libraryProcedure.input(previewInput).query(({ ctx, input }) =>
    withRLS(ctx, async (tx) => {
      const source =
        "templateId" in input
          ? (await requireTemplate(tx, ctx.orgId, input.templateId)).bodyHtml
          : input.bodyHtml;
      const records = await getMergeRecords(tx, ctx.orgId, input);
      return renderTemplate(source, mergeValues(records, input));
    }),
  ),

  createTemplate: managerProcedure
    .input(templateInput)
    .mutation(({ ctx, input }) =>
      withRLS(ctx, async (tx) => {
        const prepared = validateSource(input.bodyHtml);
        const [row] = await tx
          .insert(contractTemplates)
          .values({
            orgId: ctx.orgId,
            createdBy: ctx.userId,
            name: input.name,
            description: input.description || null,
            bodyHtml: prepared.html,
            variablesJson: prepared.variables,
          })
          .returning({ id: contractTemplates.id });
        if (!row) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        return row;
      }),
    ),

  updateTemplate: managerProcedure
    .input(updateTemplateInput)
    .mutation(({ ctx, input }) =>
      withRLS(ctx, async (tx) => {
        const prepared =
          input.bodyHtml === undefined
            ? undefined
            : validateSource(input.bodyHtml);
        const [row] = await tx
          .update(contractTemplates)
          .set({
            name: input.name,
            description: input.description || null,
            bodyHtml: prepared?.html,
            variablesJson: prepared?.variables,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(contractTemplates.orgId, ctx.orgId),
              eq(contractTemplates.id, input.id),
            ),
          )
          .returning({ id: contractTemplates.id });
        if (!row) throw missing("Template");
        return row;
      }),
    ),

  deleteTemplate: managerProcedure
    .input(recordInput)
    .mutation(({ ctx, input }) =>
      withRLS(ctx, async (tx) => {
        const [row] = await tx
          .delete(contractTemplates)
          .where(
            and(
              eq(contractTemplates.orgId, ctx.orgId),
              eq(contractTemplates.id, input.id),
            ),
          )
          .returning({ id: contractTemplates.id });
        if (!row) throw missing("Template");
        return row;
      }),
    ),

  createClause: managerProcedure.input(clauseInput).mutation(({ ctx, input }) =>
    withRLS(ctx, async (tx) => {
      const [row] = await tx
        .insert(contractClauses)
        .values({
          ...input,
          orgId: ctx.orgId,
          createdBy: ctx.userId,
          bodyHtml: validateSource(input.bodyHtml).html,
        })
        .returning({ id: contractClauses.id });
      if (!row) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      return row;
    }),
  ),

  updateClause: managerProcedure
    .input(updateClauseInput)
    .mutation(({ ctx, input }) =>
      withRLS(ctx, async (tx) => {
        const { id, ...changes } = input;
        const [row] = await tx
          .update(contractClauses)
          .set({
            ...changes,
            bodyHtml:
              changes.bodyHtml === undefined
                ? undefined
                : validateSource(changes.bodyHtml).html,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(contractClauses.orgId, ctx.orgId),
              eq(contractClauses.id, id),
            ),
          )
          .returning({ id: contractClauses.id });
        if (!row) throw missing("Clause");
        return row;
      }),
    ),

  deleteClause: managerProcedure.input(recordInput).mutation(({ ctx, input }) =>
    withRLS(ctx, async (tx) => {
      const [row] = await tx
        .delete(contractClauses)
        .where(
          and(
            eq(contractClauses.orgId, ctx.orgId),
            eq(contractClauses.id, input.id),
          ),
        )
        .returning({ id: contractClauses.id });
      if (!row) throw missing("Clause");
      return row;
    }),
  ),

  createContractFromTemplate: managerProcedure
    .input(draftInput)
    .mutation(({ ctx, input }) => createDraft(ctx, input)),
});
