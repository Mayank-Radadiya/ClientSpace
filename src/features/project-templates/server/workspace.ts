import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { protectedProcedure, type TRPCContext } from "@/lib/trpc/init";
import type { WorkspaceView } from "../schemas";
import { limitProjectTemplateMutation } from "./rate-limit";

const orgId = z.uuid();

/** Check that context selected an explicit, verified organization membership. */
export function hasSelectedWorkspace(ctx: TRPCContext) {
  // A verified custom portal host binds its own client membership even without
  // the cookie. A cookie for another workspace cannot override the host.
  return (
    ctx.activeOrgId === ctx.orgId &&
    orgId.safeParse(ctx.activeOrgId).success &&
    ctx.availableOrgs.some(
      (org) => org.orgId === ctx.activeOrgId && org.role === ctx.role,
    )
  );
}

/** Keep query cache identity in sync with the selected server session. */
export function checkWorkspaceView(ctx: TRPCContext, view?: WorkspaceView) {
  if (view && (view.orgId !== ctx.orgId || view.userId !== ctx.userId)) {
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "Your workspace changed. Reload this page.",
    });
  }
}

/** Reject stale forms before they write into the newly selected workspace. */
export function checkExpectedWorkspace(
  ctx: TRPCContext,
  expectedOrgId: string,
) {
  if (ctx.activeOrgId !== expectedOrgId) {
    throw new TRPCError({
      code: "CONFLICT",
      message: "Your workspace changed. Reload this page before saving.",
    });
  }
}

const workspaceProcedure = protectedProcedure.use(async ({ ctx, next }) => {
  if (!hasSelectedWorkspace(ctx)) {
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "Select your workspace and try again.",
    });
  }
  const result = await next();
  if (!result.ok && result.error.code === "INTERNAL_SERVER_ERROR") {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "The request could not be completed. Try again.",
    });
  }
  return result;
});

export const teamQuery = workspaceProcedure.use(({ ctx, next }) => {
  if (ctx.role !== "owner" && ctx.role !== "admin" && ctx.role !== "member") {
    throw new TRPCError({ code: "FORBIDDEN" });
  }
  return next();
});

export const portalQuery = workspaceProcedure.use(({ ctx, next }) => {
  if (ctx.role !== "client") throw new TRPCError({ code: "FORBIDDEN" });
  return next();
});

export const teamMutation = teamQuery.use(async ({ ctx, next }) => {
  await limitProjectTemplateMutation(ctx.userId);
  return next();
});
export const adminMutation = teamQuery.use(async ({ ctx, next }) => {
  if (ctx.role !== "owner" && ctx.role !== "admin") {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Only owners and admins can manage project templates.",
    });
  }
  await limitProjectTemplateMutation(ctx.userId);
  return next();
});
export const portalMutation = portalQuery.use(async ({ ctx, next }) => {
  await limitProjectTemplateMutation(ctx.userId);
  return next();
});

export const pageSize = 50;

/** Trim a lookahead row and build a cursor for the last visible item. */
export function paginate<T extends { id: string }>(rows: T[]) {
  const items = rows.slice(0, pageSize);
  return {
    items,
    nextCursor: rows.length > pageSize ? items.at(-1)?.id : undefined,
  };
}
