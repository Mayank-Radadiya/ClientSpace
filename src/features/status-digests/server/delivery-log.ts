import { createHmac, timingSafeEqual } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, desc, eq, sql } from "drizzle-orm";
import type { TransactionScope } from "@/db/rls";
import { activityLogs } from "@/db/schema";
import { z } from "zod";

const outcomes = [
  "email_attempt",
  "email_sent",
  "email_suppressed",
  "email_failed",
  "email_unknown",
] as const;
const metadataSchema = z.object({
  outcome: z.enum(outcomes),
  definitiveRejection: z.literal(true).optional(),
  recipientHash: z.string().regex(/^[0-9a-f]{64}$/),
  windowStartedAt: z.number().int().nonnegative(),
  signature: z.string().regex(/^[0-9a-f]{64}$/),
});

type Target = { orgId: string; projectId: string; id: string };
export type DigestAttempt = Pick<
  z.infer<typeof metadataSchema>,
  "recipientHash" | "windowStartedAt"
>;
type Outcome = (typeof outcomes)[number];
export type DigestEmailOutcome =
  | Exclude<Outcome, "email_attempt">
  | "email_unavailable";

const dedupWindowMs = 86_400_000;

/** Keep journal authentication stable when infrastructure credentials rotate. */
export function digestDeliverySecret() {
  return process.env.STATUS_DIGEST_DELIVERY_SECRET?.trim();
}

function unreadableDelivery() {
  return new TRPCError({
    code: "CONFLICT",
    message:
      "Digest delivery history could not be verified. Contact an administrator.",
  });
}

function sign(secret: string, values: (string | number)[]) {
  return createHmac("sha256", secret)
    .update(JSON.stringify(values))
    .digest("hex");
}

function signEntry(
  secret: string,
  { orgId, projectId, id }: Target,
  outcome: Outcome,
  attempt: DigestAttempt,
  definitiveRejection?: true,
) {
  return sign(secret, [
    "status-digest-entry",
    orgId,
    projectId,
    id,
    outcome,
    attempt.recipientHash,
    attempt.windowStartedAt,
    ...(definitiveRejection ? ["definitive-rejection"] : []),
  ]);
}

/** Derive a keyed recipient identifier so the journal stores no address or guessable email hash. */
export function digestRecipientHash(
  secret: string,
  orgId: string,
  email: string,
) {
  return sign(secret, ["status-digest-recipient", orgId, email]);
}

/** Read authenticated delivery entries, preferring any completed successful delivery. */
export async function readDigestDelivery(
  tx: TransactionScope,
  target: Target,
  secret: string,
) {
  const entries = await tx
    .select({
      event: activityLogs.eventType,
      metadata: activityLogs.metadata,
      projectId: activityLogs.projectId,
    })
    .from(activityLogs)
    .where(
      and(
        eq(activityLogs.orgId, target.orgId),
        sql`${activityLogs.metadata}->>'entity_type' = 'status_digest'`,
        sql`${activityLogs.metadata}->>'entity_id' = ${target.id}`,
      ),
    )
    .orderBy(desc(activityLogs.createdAt), desc(activityLogs.id));
  let latest: (DigestAttempt & { outcome: Outcome }) | undefined;
  let sent: typeof latest;
  for (const { event, metadata, projectId } of entries) {
    const parsed = metadataSchema.safeParse(metadata);
    if (
      !parsed.success ||
      parsed.data.outcome !== event ||
      projectId !== target.projectId
    )
      throw unreadableDelivery();
    const { signature, outcome, definitiveRejection, ...attempt } = parsed.data;
    // The activity log permits authenticated inserts. Every entry must verify before sending.
    const expected = signEntry(
      secret,
      target,
      outcome,
      attempt,
      definitiveRejection,
    );
    if (
      !timingSafeEqual(
        Buffer.from(signature, "hex"),
        Buffer.from(expected, "hex"),
      )
    )
      throw unreadableDelivery();
    // Older failure records also covered ambiguous provider outcomes.
    const delivery = {
      ...attempt,
      outcome:
        outcome === "email_failed" && !definitiveRejection
          ? ("email_unknown" as const)
          : outcome,
    };
    if (outcome === "email_sent") sent ??= delivery;
    latest ??= delivery;
  }
  return sent ?? latest;
}

/** Append a signed delivery result or an attempt reserved for idempotent retries. */
export async function recordDigestDelivery(
  tx: TransactionScope,
  target: Target & { userId: string },
  secret: string,
  outcome: Outcome,
  attempt: DigestAttempt,
) {
  const definitiveRejection = outcome === "email_failed" ? true : undefined;
  const metadata = {
    entity_type: "status_digest",
    entity_id: target.id,
    outcome,
    recipientHash: attempt.recipientHash,
    windowStartedAt: attempt.windowStartedAt,
    definitiveRejection,
    signature: signEntry(secret, target, outcome, attempt, definitiveRejection),
  };
  await tx.insert(activityLogs).values({
    orgId: target.orgId,
    projectId: target.projectId,
    actorId: target.userId,
    eventType: outcome,
    createdAt: sql`clock_timestamp()`,
    metadata: sql`${JSON.stringify(metadata)}::jsonb`,
  });
}

/** Reuse a matching key for 24 hours, starting a new window after expiry or a recipient change. */
export function digestAttempt(recipientHash: string, previous?: DigestAttempt) {
  const now = Date.now();
  if (
    previous?.recipientHash === recipientHash &&
    now - previous.windowStartedAt < dedupWindowMs
  ) {
    return { recipientHash, windowStartedAt: previous.windowStartedAt };
  }
  return {
    recipientHash,
    windowStartedAt: Math.max(now, (previous?.windowStartedAt ?? -1) + 1),
  };
}
