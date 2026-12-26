import { z } from "zod";

export const webhookEventTypes = [
  "file.approved",
  "file.changes_requested",
  "contract.signed",
  "invoice.paid",
  "invoice.payment_failed",
] as const;

export const webhookEventType = z.enum(webhookEventTypes);
export type WebhookEventType = z.infer<typeof webhookEventType>;

export const webhookEventLabels: Record<WebhookEventType, string> = {
  "file.approved": "File approved",
  "file.changes_requested": "File changes requested",
  "contract.signed": "Contract signed",
  "invoice.paid": "Invoice paid",
  "invoice.payment_failed": "Invoice payment failed",
};
