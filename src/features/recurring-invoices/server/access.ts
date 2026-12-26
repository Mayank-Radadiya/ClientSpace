import { TRPCError } from "@trpc/server";
import { headers } from "next/headers";
import { withRLS } from "@/db/createDrizzleClient";
import type { TransactionScope } from "@/db/rls";
import { getActiveOrgRole } from "@/db/tenantReferences";
import { getActiveOrgId } from "@/lib/auth/orgSwitcher";
import type { TRPCContext } from "@/lib/trpc/init";

type ManagerContext = Pick<TRPCContext, "orgId" | "userId" | "role">;

/** Allow the default membership only when no workspace cookie was provided. */
export async function canManageRecurringInvoices(ctx: ManagerContext) {
  if (!ctx.orgId || (ctx.role !== "owner" && ctx.role !== "admin"))
    return false;
  const activeOrgId = await getActiveOrgId();
  if (activeOrgId !== undefined) return activeOrgId === ctx.orgId;

  // Next's RequestCookies drops values it cannot percent-decode.
  const cookie = (await headers()).get("cookie") ?? "";
  return !/(?:^|;)\s*active_org_id\s*=/.test(cookie);
}

/** Disallow mutations from a tab that was rendered in a different workspace. */
export function recurringInvoiceScope({ orgId, userId, role }: ManagerContext) {
  return `${orgId}/${userId}/${role}`;
}

/** Authorize the active workspace and recheck membership inside the RLS transaction. */
export async function withRecurringManager<T>(
  ctx: ManagerContext,
  scope: string | undefined,
  run: (tx: TransactionScope) => Promise<T>,
) {
  if (
    !(await canManageRecurringInvoices(ctx)) ||
    (scope !== undefined && scope !== recurringInvoiceScope(ctx))
  ) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message:
        "Only workspace owners and admins can manage recurring invoices.",
    });
  }

  try {
    return await withRLS(ctx, async (tx) => {
      const role = await getActiveOrgRole(tx, ctx);
      if (role !== "owner" && role !== "admin") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Your workspace access changed. Refresh the page.",
        });
      }
      return run(tx);
    });
  } catch (error) {
    if (error instanceof TRPCError) throw error;
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Could not complete the billing request. Try again.",
      cause: error,
    });
  }
}
