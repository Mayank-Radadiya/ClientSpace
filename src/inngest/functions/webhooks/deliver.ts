import { z } from "zod";
import { inngest } from "@/inngest/client";
import {
  attemptDelivery,
  findDueDeliveries,
} from "@/features/webhooks/server/deliveries";

const deliveryReference = z.object({ id: z.uuid(), orgId: z.uuid() });

/** Validate the worker message before looking up its organization-scoped delivery. */
export async function runDelivery(input: unknown) {
  const ref = deliveryReference.safeParse(input);
  if (!ref.success) return { skipped: "invalid_payload" };
  return { status: await attemptDelivery(ref.data) };
}

/** Recover due deliveries and manual retries from persisted deadlines. */
export async function queueDueDeliveries() {
  return (await findDueDeliveries()).map(({ id, orgId }) => ({
    name: "webhooks/deliver",
    data: { id, orgId },
  }));
}

export const deliverWebhook = inngest.createFunction(
  {
    id: "deliver-outbound-webhook",
    concurrency: { limit: 5, key: "event.data.orgId" },
    retries: 2,
  },
  { event: "webhooks/deliver" },
  async ({ event, step }) =>
    step.run("attempt-delivery", () => runDelivery(event.data)),
);

export const retryDueWebhooks = inngest.createFunction(
  { id: "retry-due-webhooks", concurrency: { limit: 1 } },
  { cron: "* * * * *" },
  async ({ step }) => {
    const events = await step.run("find-due-deliveries", queueDueDeliveries);
    if (events.length > 0) await step.sendEvent("queue-due-deliveries", events);
    return { queued: events.length };
  },
);
