import { createHash } from "node:crypto";
import { after } from "next/server";
import { z } from "zod";
import { inngest } from "@/inngest/client";
import { webhookEventLabels, webhookEventType } from "../events";

const eventFields = z.object({
  type: webhookEventType,
  orgId: z.uuid().transform((id) => id.toLowerCase()),
  entityId: z.uuid().transform((id) => id.toLowerCase()),
  occurredAt: z.iso.datetime(),
});

const eventInput = eventFields.extend({
  sourceId: z.string().min(1).max(255).optional(),
});
const webhookEvent = eventFields
  .extend({
    id: z.string().max(150),
    summary: z.string().max(80),
  })
  .strict();

type WebhookEventInput = z.infer<typeof eventInput>;
export type WebhookEvent = z.infer<typeof webhookEvent>;

const eventIdPattern =
  /^v1\.([a-z_]+\.[a-z_]+)\.([a-z0-9]+)\.([0-9a-f-]{36})(?:\.([A-Za-z0-9_-]{22}))?$/;

/** Encode the safe fields needed to retry an event without persisting a second payload. */
export function buildWebhookEvent(input: WebhookEventInput): WebhookEvent {
  const { type, orgId, entityId, occurredAt, sourceId } =
    eventInput.parse(input);
  const instant = new Date(occurredAt);
  const timestamp = instant.getTime().toString(36);
  const discriminator = sourceId
    ? "." +
      createHash("sha256").update(sourceId).digest("base64url").slice(0, 22)
    : "";
  const id = `v1.${type}.${timestamp}.${entityId}${discriminator}`;
  return {
    id,
    type,
    orgId,
    entityId,
    occurredAt: instant.toISOString(),
    summary: webhookEventLabels[type],
  };
}

/** Rebuild a delivery's original body using the event ID in its tenant-scoped history. */
export function restoreWebhookEvent(
  orgId: string,
  type: string,
  id: string,
): WebhookEvent | null {
  const match = eventIdPattern.exec(id);
  if (!match || match[1] !== type) return null;
  const timestamp = Number.parseInt(match[2]!, 36);
  if (timestamp.toString(36) !== match[2] || timestamp < 0) return null;
  const instant = new Date(timestamp);
  if (!Number.isFinite(instant.getTime())) return null;
  const parsed = eventFields.safeParse({
    orgId,
    type,
    entityId: match[3],
    occurredAt: instant.toISOString(),
  });
  if (!parsed.success) return null;
  const data = parsed.data;
  return { id, ...data, summary: webhookEventLabels[data.type] };
}

/** Accept only a canonical minimal event from the queue. */
export function parseWebhookEvent(input: unknown): WebhookEvent | null {
  const parsed = webhookEvent.safeParse(input);
  if (!parsed.success) return null;
  const { id, type, orgId, entityId, occurredAt, summary } = parsed.data;
  const event = restoreWebhookEvent(orgId, type, id);
  return event?.entityId === entityId &&
    event.occurredAt === occurredAt &&
    event.summary === summary
    ? event
    : null;
}

/** Create a tenant-scoped Inngest event with a stable deduplication key. */
export function outboundWebhookEvent(input: WebhookEventInput) {
  const data = buildWebhookEvent(input);
  return { id: `${data.orgId}:${data.id}`, name: "webhooks/event", data };
}

/** Queue committed request events after the response, keeping queue failures out of the write path. */
export function scheduleWebhookEvents(
  events: WebhookEventInput[],
  onEnqueued?: (acknowledged: boolean) => Promise<void>,
) {
  if (events.length === 0) return false;
  const enqueue = async () => {
    let acknowledged = false;
    try {
      // Chunk bulk approvals to keep the amount sent in a single request bounded.
      for (let offset = 0; offset < events.length; offset += 100) {
        await inngest.send(
          events.slice(offset, offset + 100).map(outboundWebhookEvent),
        );
      }
      acknowledged = true;
    } catch {
      console.error("Could not enqueue webhook events");
    }
    await onEnqueued?.(acknowledged);
  };
  try {
    after(enqueue);
    return true;
  } catch {
    // A direct procedure caller has no response lifecycle for a request-scoped event.
    console.error("Could not schedule webhook events outside a request");
    return false;
  }
}
