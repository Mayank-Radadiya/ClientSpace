import { TRPCError } from "@trpc/server";
import { and, eq, ilike, ne } from "drizzle-orm";
import { clients, projects } from "@/db/schema";
import { createTRPCRouter, protectedProcedure } from "@/lib/trpc/init";
import { z } from "zod";
import {
  digestScope,
  editInput,
  generateInput,
  portalListInput,
  publishInput,
  retryEmailInput,
  validDigestText,
  teamListInput,
} from "../schemas";
import {
  activeDigestClient,
  enforceDigestMutationLimit,
  requireDigestWorkspace,
  resolveDigestClient,
  withDigestWorkspace,
} from "./access";
import {
  digestIdentity,
  digestNotFound,
  editDigestDraft,
  findPeriodDigest,
  insertDigestDraft,
  listDigests,
} from "./drafts";
import { publishDigest, retryDigestEmail } from "./publish";
import {
  findDigestProject,
  generateScopedDigestCopy,
  readDigestSources,
} from "./sources";

const digestMutation = protectedProcedure.use(async ({ ctx, next, path }) => {
  requireDigestWorkspace(ctx, "team");
  const operation = path.split(".").at(-1);
  if (
    operation === "generate" ||
    operation === "edit" ||
    operation === "publish" ||
    operation === "retryEmail"
  ) {
    await enforceDigestMutationLimit(ctx.userId, operation);
  }
  return next();
});

export const statusDigestsRouter = createTRPCRouter({
  listTeam: protectedProcedure
    .input(teamListInput)
    .query(({ ctx, input }) =>
      withDigestWorkspace(ctx, "team", input.scope, (tx) =>
        listDigests(tx, ctx.orgId, input),
      ),
    ),
  listPortal: protectedProcedure
    .input(portalListInput)
    .query(({ ctx, input }) =>
      withDigestWorkspace(ctx, "client", input.scope, async (tx) => {
        const clientId = await resolveDigestClient(tx, ctx);
        return listDigests(tx, ctx.orgId, {
          ...input,
          portal: { clientId, userId: ctx.userId },
        });
      }),
    ),
  targets: protectedProcedure
    .input(
      z.object({
        scope: digestScope,
        search: z.string().trim().max(100).refine(validDigestText).default(""),
      }),
    )
    .query(({ ctx, input }) =>
      withDigestWorkspace(ctx, "team", input.scope, (tx) =>
        tx
          .select({ id: projects.id, name: projects.name })
          .from(projects)
          .innerJoin(
            clients,
            and(
              eq(clients.id, projects.clientId),
              activeDigestClient(ctx.orgId),
            ),
          )
          .where(
            and(
              eq(projects.orgId, ctx.orgId),
              ne(projects.status, "archived"),
              input.search
                ? ilike(
                    projects.name,
                    `%${input.search.replace(/[\\%_]/g, "\\$&")}%`,
                  )
                : undefined,
            ),
          )
          .orderBy(projects.name, projects.id)
          .limit(30),
      ),
    ),
  generate: digestMutation
    .input(generateInput)
    .mutation(async ({ ctx, input }) => {
      const { projectId, periodStart, periodEnd, scope } = input;
      const period = { periodStart, periodEnd };
      const selected = await withDigestWorkspace(
        ctx,
        "team",
        scope,
        async (tx) => {
          const target = await findDigestProject(tx, {
            orgId: ctx.orgId,
            projectId,
          });
          if (!target) throw digestNotFound();
          const key = {
            orgId: target.orgId,
            projectId,
            clientId: target.clientId,
            ...period,
          };
          const existing = await findPeriodDigest(tx, key);
          if (existing) return { existing } as const;
          return {
            key,
            sources: await readDigestSources(tx, target, period),
          } as const;
        },
      );
      if ("existing" in selected && selected.existing) {
        return {
          ...digestIdentity(selected.existing),
          method: "existing",
        } as const;
      }
      const { key, sources } = selected;
      const { copy, method } = await generateScopedDigestCopy(
        sources,
        key,
        ctx.userId,
      ).catch((error: unknown) => {
        if (error instanceof TRPCError) throw error;
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Could not prepare the digest. Try again.",
        });
      });
      return withDigestWorkspace(ctx, "team", scope, async (tx) => {
        if (!(await findDigestProject(tx, key))) throw digestNotFound();
        const created = await insertDigestDraft(tx, key, ctx.userId, copy);
        const row = created ?? (await findPeriodDigest(tx, key));
        if (!row) throw digestNotFound();
        return {
          ...digestIdentity(row),
          method: created ? method : "existing",
        } as const;
      });
    }),
  edit: digestMutation
    .input(editInput)
    .mutation(({ ctx, input }) =>
      withDigestWorkspace(ctx, "team", input.scope, (tx) =>
        editDigestDraft(tx, ctx.orgId, input),
      ),
    ),
  publish: digestMutation
    .input(publishInput)
    .mutation(({ ctx, input }) => publishDigest(ctx, input)),
  retryEmail: digestMutation
    .input(retryEmailInput)
    .mutation(({ ctx, input }) => retryDigestEmail(ctx, input)),
});
