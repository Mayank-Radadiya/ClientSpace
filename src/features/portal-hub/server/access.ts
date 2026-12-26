import { and, eq, ne, type SQLWrapper } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { withRLS } from "@/db/createDrizzleClient";
import type { TransactionScope } from "@/db/rls";
import { clients, projects } from "@/db/schema";
import { getActiveOrgRole } from "@/db/tenantReferences";
import { protectedProcedure, type TRPCContext } from "@/lib/trpc/init";

const orgId = z.uuid();

export const clientProcedure = protectedProcedure.use(({ ctx, next }) => {
  // Context binds a verified custom domain before considering the workspace cookie.
  if (
    ctx.activeOrgId !== ctx.orgId ||
    !orgId.safeParse(ctx.activeOrgId).success ||
    !ctx.availableOrgs.some(
      (org) => org.orgId === ctx.activeOrgId && org.role === ctx.role,
    )
  ) {
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "Sign in again to open your workspace.",
    });
  }
  if (ctx.role !== "client") throw new TRPCError({ code: "FORBIDDEN" });
  return next();
});

type PortalClient = { orgId: string; userId: string; clientId: string };

/** Recheck membership and resolve exactly one current client link inside the read transaction. */
export async function requirePortalClient(
  tx: TransactionScope,
  { orgId, userId }: TRPCContext,
): Promise<PortalClient> {
  if ((await getActiveOrgRole(tx, { orgId, userId })) !== "client") {
    throw new TRPCError({ code: "FORBIDDEN" });
  }

  const [client, duplicate] = await tx
    .select({ id: clients.id })
    .from(clients)
    .where(
      and(
        eq(clients.orgId, orgId),
        eq(clients.userId, userId),
        eq(clients.status, "active"),
        ne(clients.lifecycleStatus, "archived"),
      ),
    )
    .limit(2);
  if (!client || duplicate) throw new TRPCError({ code: "FORBIDDEN" });
  return { orgId, userId, clientId: client.id };
}

/** Run a read with RLS and the verified portal client for the active organization. */
export function withPortalClient<T>(
  ctx: TRPCContext,
  read: (tx: TransactionScope, client: PortalClient) => Promise<T>,
) {
  return withRLS(ctx, async (tx) =>
    read(tx, await requirePortalClient(tx, ctx)),
  );
}

/** Match the exact project, organization and client for a project-linked row. */
export function ownedProject(
  viewer: PortalClient,
  record: { orgId: SQLWrapper; projectId: SQLWrapper },
) {
  return and(
    eq(projects.id, record.projectId),
    eq(projects.orgId, record.orgId),
    eq(projects.clientId, viewer.clientId),
  );
}
