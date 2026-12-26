import { createHmac } from "node:crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { TransactionScope } from "@/db/rls";
import { activityLogs } from "@/db/schema";
import { z } from "zod";

const outcomes = [
  "email_attempt",
  "email_sent",
  "email_suppressed",
  "email_failed",
] as const;
const metadataSchema = z.object({
  recipientHash: z.string().regex(/^[0-9a-f]{64}$/),
  windowStartedAt: z.number().int().nonnegative(),
  signature: z.string().regex(/^[0-9a-f]{64}$/),
});

type Target = { orgId: string; projectId: string; id: string };
type Attempt = Pick<
  z.infer<typeof metadataSchema>,
  "recipientHash" | "windowStartedAt"
>;
type Outcome = (typeof outcomes)[number];
export type DigestEmailOutcome = Exclude<Outcome, "email_attempt">;

/** Keep journal authentication stable when infrastructure credentials rotate. */
export function digestDeliverySecret() {
  return (
    process.env.STATUS_DIGEST_DELIVERY_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );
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
  attempt: Attempt,
) {
  return sign(secret, [
    "status-digest-entry",
    orgId,
    projectId,
    id,
    outcome,
    attempt.recipientHash,
    attempt.windowStartedAt,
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
    .select({ event: activityLogs.eventType, metadata: activityLogs.metadata })
    .from(activityLogs)
    .where(
      and(
        eq(activityLogs.orgId, target.orgId),
        eq(activityLogs.projectId, target.projectId),
        sql`${activityLogs.metadata}->>'entity_type' = 'status_digest'`,
        sql`${activityLogs.metadata}->>'entity_id' = ${target.id}`,
        inArray(activityLogs.eventType, outcomes),
      ),
    )
    .orderBy(desc(activityLogs.createdAt), desc(activityLogs.id));
  let latest: (Attempt & { outcome: Outcome }) | undefined;
  for (const { event, metadata } of entries) {
    const outcome = outcomes.find((value) => value === event);
    const parsed = metadataSchema.safeParse(metadata);
    if (!outcome || !parsed.success) continue;
    const { signature, ...attempt } = parsed.data;
    // The general activity log allows authenticated inserts. Accept only server-authenticated entries.
    if (signature !== signEntry(secret, target, outcome, attempt)) continue;
    const delivery = { ...attempt, outcome };
    if (outcome === "email_sent") return delivery;
    latest ??= delivery;
  }
  return latest;
}

/** Append a signed delivery result or an attempt reserved for idempotent retries. */
export async function recordDigestDelivery(
  tx: TransactionScope,
  target: Target & { userId: string },
  secret: string,
  outcome: Outcome,
  attempt: Attempt,
) {
  const metadata = {
    entity_type: "status_digest",
    entity_id: target.id,
    outcome,
    recipientHash: attempt.recipientHash,
    windowStartedAt: attempt.windowStartedAt,
    signature: signEntry(secret, target, outcome, attempt),
  };
  await tx.insert(activityLogs).values({
    orgId: target.orgId,
    projectId: target.projectId,
    actorId: target.userId,
    eventType: outcome,
    metadata: sql`${JSON.stringify(metadata)}::jsonb`,
  });
}

/** Reuse a matching key for 24 hours, starting a new window after expiry or a recipient change. */
export function digestAttempt(recipientHash: string, previous?: Attempt) {
  const now = Date.now();
  if (
    previous?.recipientHash === recipientHash &&
    now - previous.windowStartedAt < 86_400_000
  ) {
    return { recipientHash, windowStartedAt: previous.windowStartedAt };
  }
  return {
    recipientHash,
    windowStartedAt: Math.max(now, (previous?.windowStartedAt ?? -1) + 1),
  };
}
