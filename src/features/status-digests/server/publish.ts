import { TRPCError } from "@trpc/server";
import { and, eq, inArray, sql } from "drizzle-orm";
import { withSystemRLS } from "@/db/createDrizzleClient";
import {
  bouncedEmails,
  clients,
  orgMemberships,
  statusDigests as digests,
} from "@/db/schema";
import { getAppUrl } from "@/lib/app-url";
import { workspacePortalPath } from "@/lib/auth/portal-destination";
import { getResend } from "@/lib/resend/server";
import type { TRPCContext } from "@/lib/trpc/init";
import { z } from "zod";
import { activeDigestClient, requireDigestWorkspace } from "./access";
import { digestChanged, digestNotFound } from "./drafts";

const emailAddress = z.email().max(254);
const sender = "ClientSpace <hello@clientspace.qzz.io>";

async function notifyRecipient({
  email,
  orgId,
  id,
}: {
  email: string;
  orgId: string;
  id: string;
}) {
  if (!process.env.RESEND_API_KEY?.trim()) return false;
  const path = `/portal/digests?${new URLSearchParams({ digest: id })}`;
  const url = getAppUrl(workspacePortalPath(orgId, path));
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const resend = getResend();
    const { error } = await Promise.race([
      resend.emails.send(
        {
          from:
            process.env.DEFAULT_FROM_EMAIL ??
            process.env.RESEND_FROM_EMAIL ??
            sender,
          to: email,
          subject: "A new project status digest is available",
          text: `View your project status digest in ClientSpace:\n${url}`,
        },
        { idempotencyKey: `status-digest:${id}` },
      ),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Email request timed out.")),
          8_000,
        );
      }),
    ]);
    return error === null;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function publishDenied() {
  return new TRPCError({
    code: "FORBIDDEN",
    message: "Only workspace owners and admins can publish digests.",
  });
}

/** Publish the reviewed version once, after confirmed notification or permanent bounce suppression. */
export async function publishDigest(
  ctx: TRPCContext,
  { id, revision, scope }: { id: string; revision: string; scope?: string },
): Promise<{ id: string; outcome: "sent" | "suppressed" | "failed" }> {
  requireDigestWorkspace(ctx, "team", scope);
  if (ctx.role !== "owner" && ctx.role !== "admin") throw publishDenied();
  const { orgId, userId } = ctx;

  try {
    // Phase 4 policies allow team edits but deliberately reserve promotion for service_role.
    return await withSystemRLS(async (tx) => {
      const [membership] = await tx
        .select({ role: orgMemberships.role })
        .from(orgMemberships)
        .where(
          and(
            eq(orgMemberships.orgId, orgId),
            eq(orgMemberships.userId, userId),
            inArray(orgMemberships.role, ["owner", "admin"]),
          ),
        )
        .for("share");
      if (!membership || membership.role !== ctx.role) throw publishDenied();

      const where = and(eq(digests.id, id), eq(digests.orgId, orgId));
      const [digest] = await tx
        .select({
          clientId: digests.clientId,
          status: digests.status,
          updatedAt: digests.updatedAt,
        })
        .from(digests)
        .where(where)
        .for("update");
      if (!digest) throw digestNotFound();
      if (
        digest.status !== "draft" ||
        digest.updatedAt.toISOString() !== revision
      )
        throw digestChanged();

      const [client] = await tx
        .select({ email: clients.email })
        .from(clients)
        .where(and(activeDigestClient(orgId), eq(clients.id, digest.clientId)))
        .for("share");
      if (!client)
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "This client must be active to publish a digest.",
        });
      const email = emailAddress.safeParse(client.email.trim().toLowerCase());
      if (!email.success) return { id, outcome: "failed" };

      const [bounce] = await tx
        .select({ id: bouncedEmails.id })
        .from(bouncedEmails)
        .where(
          and(
            eq(bouncedEmails.email, email.data),
            eq(bouncedEmails.bounceType, "permanent"),
          ),
        )
        .limit(1);
      // The lock serializes concurrent sends. The stable email key covers retry after a lost response.
      if (
        !bounce &&
        !(await notifyRecipient({ email: email.data, orgId, id }))
      ) {
        return { id, outcome: "failed" };
      }

      await tx
        .update(digests)
        .set({
          status: "sent",
          sentAt: sql`clock_timestamp()`,
          updatedAt: sql`greatest(clock_timestamp(), ${digests.updatedAt} + interval '1 millisecond')`,
        })
        .where(where);
      return { id, outcome: bounce ? "suppressed" : "sent" };
    });
  } catch (error) {
    if (error instanceof TRPCError) throw error;
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Could not publish the digest. Try again.",
    });
  }
}
