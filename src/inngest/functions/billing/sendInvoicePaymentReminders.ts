import { NonRetriableError } from "inngest";
import { dateWithOffset } from "@/features/recurring-invoices/recurrence";
import { reminderInput } from "@/features/recurring-invoices/schemas";
import {
  dispatchReminder,
  findReminderCandidates,
  reminderBatchSize,
} from "@/features/recurring-invoices/server/reminders";
import { inngest } from "@/inngest/client";

export const sendInvoicePaymentReminders = inngest.createFunction(
  { id: "billing-scan-invoice-reminders" },
  { cron: "0 9 * * *" },
  async ({ event, step }) => {
    const today = dateWithOffset(new Date(event.ts ?? Date.now()), 0);
    let cursor: string | undefined;
    do {
      const key = cursor ?? "first";
      const candidates = await step.run(`find-reminders-${key}`, () =>
        findReminderCandidates(today, cursor),
      );
      if (candidates.length) {
        await step.sendEvent(
          `dispatch-${key}`,
          candidates.map((data) => ({
            id: `payment-reminder:${data.invoiceId}:${data.stage}:${today}`,
            name: "billing/invoice-reminder.due" as const,
            data,
          })),
        );
      }
      cursor =
        candidates.length === reminderBatchSize
          ? candidates.at(-1)?.invoiceId
          : undefined;
    } while (cursor);
  },
);

export const deliverInvoicePaymentReminder = inngest.createFunction(
  { id: "billing-deliver-invoice-reminder", idempotency: "event.id" },
  { event: "billing/invoice-reminder.due" },
  async ({ event, step }) => {
    const parsed = reminderInput.safeParse(event.data);
    if (!parsed.success)
      throw new NonRetriableError("Invalid payment reminder.");
    const data = parsed.data;
    return step.run("deliver-reminder", async () => {
      const status =
        data.today === dateWithOffset(new Date(), 0)
          ? await dispatchReminder(data)
          : "skipped";
      if (status === "retryable_failure") {
        throw new Error(
          "Payment reminder was not accepted. Retry delivery shortly.",
        );
      }
      return status;
    });
  },
);
