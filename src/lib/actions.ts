"use server";

import { revalidateTag } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { withRLS } from "@/db/createDrizzleClient";
import { assets, invoices } from "@/db/schema";
import { findOrgProject, getActiveOrgRole } from "@/db/tenantReferences";
import { getSessionContext } from "@/lib/auth/session";

const tagSchema = z.string().max(90);
const allowedTag =
  /^org-([0-9a-f-]{36})-(?:(files|projects|invoices)|(asset|project|invoice)-([0-9a-f-]{36}))$/;
const uuid = z.uuid();
const rejected = { success: false, error: "Failed to revalidate cache tag." };

/** Invalidate an allowed collection or visible record in the active organization. */
export async function revalidateTagAction(tag: string) {
  const parsed = tagSchema.safeParse(tag);
  if (!parsed.success) return rejected;
  const match = allowedTag.exec(parsed.data);
  if (!match) return rejected;
  const [, orgId, collection, record, id] = match;
  if (
    !uuid.safeParse(orgId).success ||
    (!collection && !uuid.safeParse(id).success)
  ) {
    return rejected;
  }

  try {
    const ctx = await getSessionContext();
    if (!ctx || ctx.orgId !== orgId) return rejected;

    const visible = await withRLS(ctx, async (tx) => {
      if (!id) return getActiveOrgRole(tx, ctx);
      if (record === "project") return findOrgProject(tx, ctx.orgId, id);
      if (record === "asset") {
        return tx.query.assets.findFirst({
          where: and(eq(assets.orgId, ctx.orgId), eq(assets.id, id)),
          columns: { id: true },
        });
      }
      return tx.query.invoices.findFirst({
        where: and(eq(invoices.orgId, ctx.orgId), eq(invoices.id, id)),
        columns: { id: true },
      });
    });
    if (!visible) return rejected;

    revalidateTag(`org-${ctx.orgId}-${collection ?? `${record}-${id}`}`, "max");
    return { success: true };
  } catch (error) {
    console.error("[revalidateTagAction] Cache invalidation failed:", error);
    return rejected;
  }
}
