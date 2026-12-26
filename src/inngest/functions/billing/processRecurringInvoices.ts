import { NonRetriableError } from "inngest";
import {
  findDueOccurrences,
  issueOccurrence,
  occurrenceEvent,
  sendRecurringInvoice,
} from "@/features/recurring-invoices/server/invoice-occurrence";
import { occurrenceInput } from "@/features/recurring-invoices/schemas";
import { inngest } from "@/inngest/client";

export const processRecurringInvoices = inngest.createFunction(
  { id: "billing-process-recurring-invoices" },
  { cron: "*/15 * * * *" },
  async ({ step, event }) => {
    const now = new Date(event.ts ?? Date.now());
    let cursor: string | undefined;
    do {
      const key = cursor ?? "first";
      const page = await step.run(`find-due-${key}`, () =>
        findDueOccurrences(now, cursor),
      );
      if (page.occurrences.length) {
        await step.sendEvent(
          `dispatch-${key}`,
          page.occurrences.map(occurrenceEvent),
        );
      }
      cursor = page.cursor;
    } while (cursor);
  },
);

export const issueRecurringInvoice = inngest.createFunction(
  { id: "billing-issue-recurring-invoice", idempotency: "event.id" },
  { event: "billing/recurring-invoice.due" },
  async ({ event, step }) => {
    const parsed = occurrenceInput.safeParse(event.data);
    if (!parsed.success)
      throw new NonRetriableError("Invalid recurring invoice occurrence.");
    const data = parsed.data;
    const invoice = await step.run("issue-occurrence", () =>
      issueOccurrence(data, new Date()),
    );
    if (!invoice?.autoSend) return invoice;

    const sent = await step.run("auto-send-invoice", () =>
      sendRecurringInvoice(data, invoice),
    );
    if (sent) {
      await step.sendEvent("generate-invoice-pdf", {
        id: `recurring-invoice-pdf:${invoice.invoiceId}`,
        name: "invoices/generate.pdf.requested",
        data: { orgId: data.orgId, invoiceId: invoice.invoiceId },
      });
    }
    return invoice;
  },
);
