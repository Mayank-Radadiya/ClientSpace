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
import type { publishInput, retryEmailInput } from "../schemas";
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

type EmailInput = z.infer<typeof retryEmailInput>;
type PublishInput = z.infer<typeof publishInput>;
type DeliveryOutcome = "sent" | "suppressed" | "published_email_failed";

async function deliverDigest(
  ctx: TRPCContext,
  input: EmailInput,
  review?: PublishInput,
) {
  const { id, scope } = input;
  requireDigestWorkspace(ctx, "team", scope);
  if (ctx.role !== "owner" && ctx.role !== "admin") throw publishDenied();
  const { orgId, userId } = ctx;

  // Resolve authorization and publish before giving any external provider a portal link.
  const recipient = await withSystemRLS(async (tx) => {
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
        summaryMarkdown: digests.summaryMarkdown,
        changeOrders: digests.changeOrdersJson,
      })
      .from(digests)
      .where(where)
      .for("update");
    if (!digest) throw digestNotFound();
    if (
      review
        ? digest.status !== "draft" ||
          digest.updatedAt.toISOString() !== review.revision ||
          digest.summaryMarkdown !== review.reviewed.summaryMarkdown ||
          JSON.stringify(digest.changeOrders) !==
            JSON.stringify(review.reviewed.changeOrders)
        : digest.status !== "sent"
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
        message: "This client must be active to publish or email a digest.",
      });
    const email = emailAddress.safeParse(client.email.trim().toLowerCase());
    if (!email.success)
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "Enter a valid client email before sending.",
      });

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
    // Permanent bounces still get a portal archive entry, which needs no email configuration.
    if (!bounce && !process.env.RESEND_API_KEY?.trim())
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "Configure digest email delivery before sending.",
      });

    if (review)
      await tx
        .update(digests)
        .set({
          status: "sent",
          sentAt: sql`clock_timestamp()`,
          updatedAt: sql`greatest(clock_timestamp(), ${digests.updatedAt} + interval '1 millisecond')`,
        })
        .where(where);
    return bounce ? null : email.data;
  });

  const outcome: DeliveryOutcome =
    recipient === null
      ? "suppressed"
      : (await notifyRecipient({ email: recipient, orgId, id }))
        ? "sent"
        : "published_email_failed";
  return { id, outcome };
}

async function deliverWithSafeErrors(
  ctx: TRPCContext,
  input: EmailInput,
  review?: PublishInput,
) {
  try {
    return await deliverDigest(ctx, input, review);
  } catch (error) {
    if (error instanceof TRPCError) throw error;
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Could not complete the digest request. Try again.",
    });
  }
}

/** Commit a reviewed draft before sending its notification. */
export function publishDigest(ctx: TRPCContext, input: PublishInput) {
  return deliverWithSafeErrors(ctx, input, input);
}

/** Retry notification of an already published digest with the original provider key. */
export function retryDigestEmail(ctx: TRPCContext, input: EmailInput) {
  return deliverWithSafeErrors(ctx, input);
}
