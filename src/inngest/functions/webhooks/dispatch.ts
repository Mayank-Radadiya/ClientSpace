import { and, eq } from "drizzle-orm";
import type { GetStepTools } from "inngest";
import { z } from "zod";
import { withSystemRLS } from "@/db/createDrizzleClient";
import { contracts } from "@/db/schema";
import { queueDeliveries } from "@/features/webhooks/server/deliveries";
import {
  outboundWebhookEvent,
  parseWebhookEvent,
} from "@/features/webhooks/server/events";
import { sendSlackAlert } from "@/features/webhooks/server/slack";
import { inngest } from "@/inngest/client";

type DispatchStep = Pick<GetStepTools<typeof inngest>, "run" | "sendEvent">;
const dispatchPayload = z.looseObject({
  slackPaymentIntentId: z.unknown().optional(),
});
const signedPayload = z.object({ orgId: z.uuid(), contractId: z.uuid() });

/** Fan out a canonical event without letting a failed Slack post block outbound delivery. */
export async function dispatchWebhookEvent(data: unknown, step: DispatchStep) {
  const parsed = dispatchPayload.safeParse(data);
  if (!parsed.success) return { skipped: "invalid_payload" };
  // Only the queue uses the intent reference. Delivery storage and signing use the canonical event.
  const { slackPaymentIntentId, ...body } = parsed.data;
  const event = parseWebhookEvent(body);
  if (
    !event ||
    (slackPaymentIntentId !== undefined &&
      event.type !== "invoice.payment_failed")
  ) {
    return { skipped: "invalid_payload" };
  }
  const rows = await step.run("create-delivery-rows", () =>
    queueDeliveries(event),
  );
  for (let offset = 0; offset < rows.length; offset += 100) {
    await step.sendEvent(
      `send-deliveries-${offset}`,
      rows.slice(offset, offset + 100).map((row) => ({
        name: "webhooks/deliver",
        data: row,
      })),
    );
  }
  const slack = await step.run("post-workspace-slack-alert", () =>
    sendSlackAlert(event, slackPaymentIntentId),
  );
  return { queued: rows.length, slack };
}

export const dispatchWebhook = inngest.createFunction(
  {
    id: "dispatch-webhook-event",
    idempotency: "event.id",
    concurrency: { limit: 5, key: "event.data.orgId" },
  },
  { event: "webhooks/event" },
  async ({ event, step }) => dispatchWebhookEvent(event.data, step),
);

export const emitContractSignedWebhook = inngest.createFunction(
  { id: "emit-contract-signed-webhook", idempotency: "event.id" },
  { event: "contracts/signed" },
  async ({ event, step }) => {
    const input = signedPayload.safeParse(event.data);
    if (!input.success) return { skipped: "invalid_payload" };
    const { contractId, orgId } = input.data;
    const occurredAt = await step.run("load-committed-signing", () =>
      withSystemRLS(async (tx) => {
        const row = await tx.query.contracts.findFirst({
          where: and(
            eq(contracts.id, contractId),
            eq(contracts.orgId, orgId),
            eq(contracts.status, "signed"),
          ),
          columns: { signedAt: true },
        });
        return row?.signedAt?.toISOString() ?? null;
      }),
    );
    if (!occurredAt) return { skipped: "contract_not_signed" };
    await step.sendEvent(
      "emit-contract-webhook",
      outboundWebhookEvent({
        type: "contract.signed",
        orgId,
        entityId: contractId,
        occurredAt,
      }),
    );
    return { ok: true };
  },
);
