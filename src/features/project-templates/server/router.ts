import { z } from "zod";
import { createTRPCRouter } from "@/lib/trpc/init";
import { revalidateProjectCache } from "@/features/projects/server/cache";
import {
  checklistItemId,
  checklistPage,
  createChecklistInput,
  expectedWorkspace,
  idSchema,
  instantiateInput,
  pageSchema,
  templateInput,
  templateUpdate,
  updateChecklistInput,
} from "../schemas";
import {
  completeChecklistItem,
  createChecklistItem,
  listChecklist,
  myChecklist,
  removeChecklistItem,
  updateChecklistItem,
} from "./checklist";
import {
  createTemplate,
  instantiateProjectFromTemplate,
  listTemplateClients,
  listTemplates,
  removeTemplate,
  updateTemplate,
} from "./templates";
import {
  adminMutation,
  checkExpectedWorkspace,
  checkWorkspaceView,
  portalMutation,
  portalQuery,
  teamMutation,
  teamQuery,
} from "./workspace";

export const projectTemplatesRouter = createTRPCRouter({
  list: teamQuery.input(pageSchema).query(({ ctx, input }) => {
    checkWorkspaceView(ctx, input.view);
    return listTemplates(ctx, input.cursor);
  }),
  listClients: teamQuery
    .input(
      pageSchema.extend({ search: z.string().trim().max(120).default("") }),
    )
    .query(({ ctx, input }) => {
      checkWorkspaceView(ctx, input.view);
      return listTemplateClients(ctx, input.search, input.cursor);
    }),
  create: adminMutation
    .input(templateInput.extend(expectedWorkspace))
    .mutation(({ ctx, input: { expectedOrgId, ...fields } }) => {
      checkExpectedWorkspace(ctx, expectedOrgId);
      return createTemplate(ctx, fields);
    }),
  update: adminMutation
    .input(templateUpdate)
    .mutation(({ ctx, input: { expectedOrgId, id, ...fields } }) => {
      checkExpectedWorkspace(ctx, expectedOrgId);
      return updateTemplate(ctx, id, fields);
    }),
  remove: adminMutation
    .input(idSchema)
    .mutation(({ ctx, input }) => removeTemplate(ctx, input.id)),
  instantiateProjectFromTemplate: adminMutation
    .input(instantiateInput.extend(expectedWorkspace))
    .mutation(async ({ ctx, input: { expectedOrgId, ...fields } }) => {
      checkExpectedWorkspace(ctx, expectedOrgId);
      const project = await instantiateProjectFromTemplate(ctx, fields);
      revalidateProjectCache(ctx.orgId, project.id);
      return project;
    }),
  listChecklist: teamQuery.input(checklistPage).query(({ ctx, input }) => {
    checkWorkspaceView(ctx, input.view);
    return listChecklist(ctx, input.projectId, input.cursor);
  }),
  createChecklistItem: teamMutation
    .input(createChecklistInput)
    .mutation(({ ctx, input }) => createChecklistItem(ctx, input)),
  updateChecklistItem: teamMutation
    .input(updateChecklistInput)
    .mutation(({ ctx, input }) => updateChecklistItem(ctx, input)),
  removeChecklistItem: teamMutation
    .input(checklistItemId)
    .mutation(({ ctx, input }) =>
      removeChecklistItem(ctx, input.projectId, input.id),
    ),
  myChecklist: portalQuery.input(pageSchema).query(({ ctx, input }) => {
    checkWorkspaceView(ctx, input.view);
    return myChecklist(ctx, input.cursor);
  }),
  completeChecklistItem: portalMutation
    .input(idSchema)
    .mutation(({ ctx, input }) => completeChecklistItem(ctx, input.id)),
});
