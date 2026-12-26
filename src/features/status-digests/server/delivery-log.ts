import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, eq, sql } from "drizzle-orm";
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
  id: z.uuid(),
  createdAt: z.iso.datetime({ precision: 6 }),
  sequence: z.number().int().positive(),
  outcome: z.enum(outcomes),
  definitiveRejection: z.literal(true).optional(),
  recipientHash: z.string().regex(/^[0-9a-f]{64}$/),
  windowStartedAt: z.number().int().nonnegative(),
  signature: z.string().regex(/^[0-9a-f]{64}$/),
});

type Target = { orgId: string; projectId: string; id: string };
type DigestAttempt = Pick<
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

type Delivery = DigestAttempt & { outcome: Outcome };
type Entry = Omit<z.infer<typeof metadataSchema>, "signature">;
type AttemptState = { outcome: Outcome; pending: number };

function signEntry(secret: string, target: Target, entry: Entry) {
  return sign(secret, [
    "status-digest-entry-v2",
    target.orgId,
    target.projectId,
    target.id,
    entry.id,
    entry.createdAt,
    entry.sequence,
    entry.outcome,
    entry.recipientHash,
    entry.windowStartedAt,
    ...(entry.definitiveRejection ? ["definitive-rejection"] : []),
  ]);
}

function attemptKey({ recipientHash, windowStartedAt }: DigestAttempt) {
  return `${recipientHash}:${windowStartedAt}`;
}

function resolveOutcome(
  previous: AttemptState | undefined,
  next: Outcome,
): Outcome {
  if (previous?.outcome === "email_sent") return "email_sent";
  if (
    (next === "email_failed" && (previous?.pending ?? 0) > 1) ||
    (previous?.outcome === "email_unknown" &&
      (next === "email_failed" || next === "email_attempt"))
  )
    return "email_unknown";
  return next;
}

/** Derive a keyed recipient identifier so the journal stores no address or guessable email hash. */
export function digestRecipientHash(
  secret: string,
  orgId: string,
  email: string,
) {
  return sign(secret, ["status-digest-recipient", orgId, email]);
}

async function readDigestJournal(
  tx: TransactionScope,
  target: Target,
  secret: string,
) {
  const rows = await tx
    .select({
      id: activityLogs.id,
      createdAt: sql<string>`to_char(${activityLogs.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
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
    );

  const entries = rows
    .map((row) => {
      const parsed = metadataSchema.safeParse(row.metadata);
      // The general activity table permits authenticated inserts. Trust only signed row bindings.
      if (
        !parsed.success ||
        parsed.data.id !== row.id ||
        parsed.data.createdAt !== row.createdAt ||
        parsed.data.outcome !== row.event ||
        row.projectId !== target.projectId
      ) {
        throw unreadableDelivery();
      }
      const { signature, ...entry } = parsed.data;
      if (
        !timingSafeEqual(
          Buffer.from(signature, "hex"),
          Buffer.from(signEntry(secret, target, entry), "hex"),
        )
      ) {
        throw unreadableDelivery();
      }
      return entry;
    })
    .sort((a, b) => a.sequence - b.sequence);
  const attempts = new Map<string, AttemptState>();
  let latest: Delivery | undefined;
  let sent: Delivery | undefined;
  for (const [index, entry] of entries.entries()) {
    if (entry.sequence !== index + 1) throw unreadableDelivery();
    const key = attemptKey(entry);
    const outcome =
      entry.outcome === "email_failed" && !entry.definitiveRejection
        ? "email_unknown"
        : entry.outcome;
    const previous = attempts.get(key);
    const resolved = resolveOutcome(previous, outcome);
    const pending = previous?.pending ?? 0;
    // One result settles at most one reservation. Another sender may have lost both journal commits.
    attempts.set(key, {
      outcome: resolved,
      pending:
        outcome === "email_attempt" ? pending + 1 : Math.max(0, pending - 1),
    });
    latest = {
      recipientHash: entry.recipientHash,
      windowStartedAt: entry.windowStartedAt,
      outcome: resolved,
    };
    if (resolved === "email_sent") sent = latest;
  }
  return {
    latest: sent ?? latest,
    attempts,
    maxSequence: entries.at(-1)?.sequence ?? 0,
  };
}

/** Read authenticated delivery entries in sequence order, preferring any successful delivery. */
export async function readDigestDelivery(
  tx: TransactionScope,
  target: Target,
  secret: string,
) {
  return (await readDigestJournal(tx, target, secret)).latest;
}

/** Append a signed transition while the caller holds the digest row lock. */
export async function recordDigestDelivery(
  tx: TransactionScope,
  target: Target & { userId: string },
  secret: string,
  proposedOutcome: Outcome,
  attempt: DigestAttempt,
) {
  const journal = await readDigestJournal(tx, target, secret);
  const outcome = resolveOutcome(
    journal.attempts.get(attemptKey(attempt)),
    proposedOutcome,
  );
  if (outcome === "email_sent" && proposedOutcome !== "email_sent")
    return outcome;

  const createdAt = new Date();
  const entry: Entry = {
    recipientHash: attempt.recipientHash,
    windowStartedAt: attempt.windowStartedAt,
    id: randomUUID(),
    createdAt: createdAt.toISOString().replace("Z", "000Z"),
    sequence: journal.maxSequence + 1,
    outcome,
    definitiveRejection: outcome === "email_failed" ? true : undefined,
  };
  const metadata = {
    entity_type: "status_digest",
    entity_id: target.id,
    ...entry,
    signature: signEntry(secret, target, entry),
  };
  await tx.insert(activityLogs).values({
    id: entry.id,
    orgId: target.orgId,
    projectId: target.projectId,
    actorId: target.userId,
    eventType: outcome,
    createdAt,
    metadata: sql`${JSON.stringify(metadata)}::jsonb`,
  });
  return outcome;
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
