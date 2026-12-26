import { TRPCError } from "@trpc/server";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { TransactionScope } from "@/db/rls";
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
import {
  digestAttempt,
  digestDeliverySecret,
  digestRecipientHash,
  readDigestDelivery,
  recordDigestDelivery,
} from "./delivery-log";
import { digestReviewFields, digestReviewHash } from "./review-hash";

const emailAddress = z.email().max(254);
const sender = "ClientSpace <hello@clientspace.qzz.io>";

async function notifyRecipient({
  email,
  orgId,
  id,
  idempotencyKey,
}: {
  email: string;
  orgId: string;
  id: string;
  idempotencyKey: string;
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
        { idempotencyKey },
      ),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Email request timed out.")),
          8_000,
        );
      }),
    ]);
    if (error === null) return "email_sent";
    const status = error?.statusCode;
    // A timeout, idempotency conflict, rate limit, or server error can leave acceptance unknown.
    return typeof status === "number" &&
      status >= 400 &&
      status < 500 &&
      ![408, 409, 429].includes(status)
      ? "email_failed"
      : "email_unknown";
  } catch {
    return "email_unknown";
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
type DeliveryOutcome =
  | "sent"
  | "suppressed"
  | "published_email_failed"
  | "published_email_unknown";

function deliveryOutcome(
  result:
    | "email_sent"
    | "email_suppressed"
    | "email_failed"
    | "email_unknown"
    | "email_attempt",
): DeliveryOutcome {
  if (result === "email_sent") return "sent";
  if (result === "email_suppressed") return "suppressed";
  return result === "email_failed"
    ? "published_email_failed"
    : "published_email_unknown";
}

async function lockDigest(tx: TransactionScope, ctx: TRPCContext, id: string) {
  const [membership] = await tx
    .select({ role: orgMemberships.role })
    .from(orgMemberships)
    .where(
      and(
        eq(orgMemberships.orgId, ctx.orgId),
        eq(orgMemberships.userId, ctx.userId),
        inArray(orgMemberships.role, ["owner", "admin"]),
      ),
    )
    .for("share");
  if (!membership || membership.role !== ctx.role) throw publishDenied();

  const [digest] = await tx
    .select({
      ...digestReviewFields,
      projectId: digests.projectId,
      clientId: digests.clientId,
      status: digests.status,
    })
    .from(digests)
    .where(and(eq(digests.id, id), eq(digests.orgId, ctx.orgId)))
    .for("update");
  if (!digest) throw digestNotFound();
  return digest;
}

async function readRecipient(
  tx: TransactionScope,
  orgId: string,
  clientId: string,
) {
  const [client] = await tx
    .select({ email: clients.email })
    .from(clients)
    .where(and(activeDigestClient(orgId), eq(clients.id, clientId)))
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
  return { email: email.data, suppressed: Boolean(bounce) };
}

function deliveryConflict() {
  return new TRPCError({
    code: "CONFLICT",
    message: "This digest email has already been sent or suppressed.",
  });
}

async function deliverDigest(
  ctx: TRPCContext,
  input: EmailInput,
  review?: PublishInput,
) {
  const { id, scope } = input;
  requireDigestWorkspace(ctx, "team", scope);
  if (ctx.role !== "owner" && ctx.role !== "admin") throw publishDenied();
  const { orgId, userId } = ctx;
  const secret = digestDeliverySecret();
  if (!secret)
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "Digest delivery records are unavailable.",
    });

  // Commit the portal entry and the attempt key before any email request.
  const prepared = await withSystemRLS(async (tx) => {
    const digest = await lockDigest(tx, ctx, id);
    if (
      review
        ? digest.status !== "draft" ||
          digestReviewHash(digest) !== review.reviewHash
        : digest.status !== "sent"
    )
      throw digestChanged();

    const target = { orgId, projectId: digest.projectId, id, userId };
    const previous = await readDigestDelivery(tx, target, secret);
    if (
      previous?.outcome === "email_sent" ||
      previous?.outcome === "email_suppressed"
    ) {
      throw deliveryConflict();
    }
    const recipient = await readRecipient(tx, orgId, digest.clientId);
    if (!recipient.suppressed && !process.env.RESEND_API_KEY?.trim())
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "Configure digest email delivery before sending.",
      });
    const attempt = digestAttempt(
      digestRecipientHash(secret, orgId, recipient.email),
      previous,
    );
    const uncertain =
      previous?.outcome === "email_unknown" ||
      previous?.outcome === "email_attempt";
    const newWindow = attempt.windowStartedAt !== previous?.windowStartedAt;
    if (
      !recipient.suppressed &&
      uncertain &&
      newWindow &&
      !input.confirmResendAfterUnknown
    )
      throw new TRPCError({
        code: "CONFLICT",
        message:
          "Delivery is uncertain. Check the client's inbox and confirm before resending.",
      });

    if (review)
      await tx
        .update(digests)
        .set({
          status: "sent",
          sentAt: sql`clock_timestamp()`,
          updatedAt: sql`greatest(clock_timestamp(), ${digests.updatedAt} + interval '1 millisecond')`,
        })
        .where(and(eq(digests.id, id), eq(digests.orgId, orgId)));

    // A durable attempt also protects against a lost connection during the result commit.
    await recordDigestDelivery(
      tx,
      target,
      secret,
      recipient.suppressed ? "email_suppressed" : "email_attempt",
      attempt,
    );
    return {
      ...attempt,
      target,
      suppressed: recipient.suppressed,
      previouslyUncertain: uncertain && !newWindow,
    };
  });
  if (prepared.suppressed) return { id, outcome: "suppressed" as const };

  let requestedEmail = false;
  try {
    const outcome = await withSystemRLS(async (tx) => {
      // Serialize email requests after publication and recheck permission before sending.
      const digest = await lockDigest(tx, ctx, id);
      if (digest.status !== "sent") throw digestChanged();
      const latest = await readDigestDelivery(tx, prepared.target, secret);
      if (
        latest?.outcome === "email_sent" ||
        latest?.outcome === "email_suppressed"
      ) {
        if (!review) throw deliveryConflict();
        return deliveryOutcome(latest.outcome);
      }
      const { email, suppressed } = await readRecipient(
        tx,
        orgId,
        digest.clientId,
      );
      const attempt = digestAttempt(
        digestRecipientHash(secret, orgId, email),
        latest,
      );
      if (
        latest?.windowStartedAt !== prepared.windowStartedAt ||
        attempt.windowStartedAt !== prepared.windowStartedAt ||
        attempt.recipientHash !== prepared.recipientHash
      ) {
        return "published_email_unknown";
      }

      let result:
        | "email_sent"
        | "email_suppressed"
        | "email_failed"
        | "email_unknown" = "email_suppressed";
      if (!suppressed) {
        requestedEmail = true;
        result = await notifyRecipient({
          orgId,
          id,
          email,
          idempotencyKey: `status-digest:${id}:${prepared.recipientHash}:${prepared.windowStartedAt}`,
        });
      }
      // A rejection of the retry cannot establish whether the previous request was accepted.
      if (result === "email_failed" && prepared.previouslyUncertain)
        result = "email_unknown";
      const recorded = await recordDigestDelivery(
        tx,
        prepared.target,
        secret,
        result,
        prepared,
      );
      return deliveryOutcome(recorded);
    });
    return { id, outcome };
  } catch (error) {
    if (!requestedEmail) throw error;

    // The provider was contacted. Record uncertainty in a separate transaction after rollback.
    // If recovery also fails, the committed attempt still requires safe retry handling.
    const outcome = await withSystemRLS(async (tx) => {
      await lockDigest(tx, ctx, id);
      const latest = await readDigestDelivery(tx, prepared.target, secret);
      if (
        latest?.outcome === "email_sent" ||
        latest?.outcome === "email_suppressed"
      ) {
        return deliveryOutcome(latest.outcome);
      }
      if (
        latest?.windowStartedAt === prepared.windowStartedAt &&
        latest.recipientHash === prepared.recipientHash
      ) {
        const recorded = await recordDigestDelivery(
          tx,
          prepared.target,
          secret,
          "email_unknown",
          prepared,
        );
        return deliveryOutcome(recorded);
      }
      return "published_email_unknown" as const;
    }).catch(() => "published_email_unknown" as const);
    return { id, outcome };
  }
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
