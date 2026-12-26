import { TRPCError } from "@trpc/server";
import { and, eq, ne } from "drizzle-orm";
import { withRLS, withSystemRLS } from "@/db/createDrizzleClient";
import type { SessionContext, TransactionScope } from "@/db/rls";
import {
  clients,
  contracts,
  contractTemplates,
  orgMemberships,
  projects,
} from "@/db/schema";
import { contractPdfTextRuns } from "@/lib/contracts/contract-document";
import { renderTemplate, type MergeValues } from "../lib/merge-variables";
import type { Selection } from "./inputs";

/** Keep library writes aligned with the template and clause RLS policies. */
export const isLibraryManager = (role: string) =>
  role === "owner" || role === "admin";

/** Match usable clients independently of either lifecycle field's state. */
export function activeClientWhere(orgId: string) {
  return and(
    eq(clients.orgId, orgId),
    eq(clients.status, "active"),
    ne(clients.lifecycleStatus, "archived"),
  );
}

/** Use the same scoped lookups for live preview and the final locked draft write. */
export async function getMergeRecords(
  tx: TransactionScope,
  orgId: string,
  { clientId, projectId }: { clientId?: string; projectId?: string },
  lock = false,
) {
  if (projectId && !clientId) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Choose a client before choosing a project.",
    });
  }

  let client;
  if (clientId) {
    const query = tx
      .select({
        id: clients.id,
        companyName: clients.companyName,
        contactName: clients.contactName,
        email: clients.email,
      })
      .from(clients)
      .where(and(activeClientWhere(orgId), eq(clients.id, clientId)));
    [client] = await (lock ? query.for("share") : query);
    if (!client)
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "Active client not found.",
      });
  }

  let project;
  if (projectId && client) {
    const query = tx
      .select({
        id: projects.id,
        name: projects.name,
        deadline: projects.deadline,
      })
      .from(projects)
      .where(
        and(
          eq(projects.id, projectId),
          eq(projects.orgId, orgId),
          eq(projects.clientId, client.id),
        ),
      );
    [project] = await (lock ? query.for("share") : query);
    if (!project)
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "Project not found for this client.",
      });
  }

  return { client, project };
}

/** Resolve a template inside the selected workspace. */
export async function requireTemplate(
  tx: TransactionScope,
  orgId: string,
  id: string,
  lock = false,
) {
  const query = tx
    .select({
      id: contractTemplates.id,
      name: contractTemplates.name,
      description: contractTemplates.description,
      bodyHtml: contractTemplates.bodyHtml,
    })
    .from(contractTemplates)
    .where(
      and(eq(contractTemplates.orgId, orgId), eq(contractTemplates.id, id)),
    );
  const [template] = await (lock ? query.for("share") : query);
  if (!template)
    throw new TRPCError({ code: "NOT_FOUND", message: "Template not found." });
  return template;
}

/** Build the complete allowlisted value map from validated selections. */
export function mergeValues(
  { client, project }: Awaited<ReturnType<typeof getMergeRecords>>,
  { currency, totalCents }: Pick<Selection, "currency" | "totalCents">,
): MergeValues {
  return {
    "client.company": client?.companyName,
    "client.contact": client?.contactName,
    "client.email": client?.email,
    "project.name": project?.name,
    "project.deadline": project?.deadline,
    total:
      totalCents === undefined
        ? null
        : (totalCents / 100).toLocaleString("en-US", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          }),
    currency,
    today: new Date().toISOString().slice(0, 10),
  };
}

async function requireManager(
  tx: TransactionScope,
  ctx: SessionContext,
  lock = false,
) {
  const query = tx
    .select({ role: orgMemberships.role })
    .from(orgMemberships)
    .where(
      and(
        eq(orgMemberships.orgId, ctx.orgId),
        eq(orgMemberships.userId, ctx.userId),
      ),
    );
  const [membership] = await (lock ? query.for("share") : query);
  if (!membership || !isLibraryManager(membership.role)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Only workspace owners and admins can create a draft.",
    });
  }
}

/** Create an unsigned draft from the latest authorized source and client values. */
export async function createDraft(ctx: SessionContext, input: Selection) {
  await withRLS(ctx, async (tx) => {
    await requireManager(tx, ctx);
    await requireTemplate(tx, ctx.orgId, input.templateId);
    await getMergeRecords(tx, ctx.orgId, input);
  });

  // Contracts have no authenticated insert policy. Lock the verified rows again
  // in the trusted transaction so concurrent changes cannot invalidate the write.
  return withSystemRLS(async (tx) => {
    await requireManager(tx, ctx, true);
    const template = await requireTemplate(
      tx,
      ctx.orgId,
      input.templateId,
      true,
    );
    const records = await getMergeRecords(tx, ctx.orgId, input, true);
    const { html } = renderTemplate(
      template.bodyHtml,
      mergeValues(records, input),
    );
    const bodyPlainText = contractPdfTextRuns(html)
      .map(({ text }) => text)
      .join("")
      .trim();
    const [draft] = await tx
      .insert(contracts)
      .values({
        orgId: ctx.orgId,
        clientId: input.clientId,
        projectId: input.projectId ?? null,
        title: template.name,
        status: "draft",
        bodyHtml: html,
        bodyPlainText,
      })
      .returning({ id: contracts.id });

    if (!draft) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    return { id: draft.id, href: `/contracts/${draft.id}` };
  });
}
