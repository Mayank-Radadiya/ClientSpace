import { serve } from "inngest/next";
import { inngest } from "@/inngest/client";
import { notificationDispatch } from "@/inngest/functions/notification-dispatch";
import { handlePaymentSucceeded } from "@/inngest/functions/stripe/handlePaymentSucceeded";
import { handlePaymentFailed } from "@/inngest/functions/stripe/handlePaymentFailed";
import { handleAccountUpdated } from "@/inngest/functions/stripe/handleAccountUpdated";
// Invoice PDF background workers
import { generateInvoicePdf } from "@/inngest/functions/invoices/generatePdf";
import { retryFailedPdfs } from "@/inngest/functions/invoices/retryFailedPdfs";
// Contract background workers
import { processSignedContract } from "@/inngest/functions/contracts/processSignedContract";
import { retryIncompleteSignedContracts } from "@/inngest/functions/contracts/retryIncompleteSignedContracts";
// AI Project Health workers
import { projectHealthNightlyAnalysis } from "@/inngest/functions/ai/projectHealthAnalysis";
import { generateWeeklyStatusDigests } from "@/inngest/functions/ai/weeklyStatusDigest";
import { singleProjectHealthAnalysis } from "@/inngest/functions/ai/singleProjectHealthAnalysis";
import {
  issueRecurringInvoice,
  processRecurringInvoices,
} from "@/inngest/functions/billing/processRecurringInvoices";
import {
  deliverInvoicePaymentReminder,
  sendInvoicePaymentReminders,
} from "@/inngest/functions/billing/sendInvoicePaymentReminders";

import {
  dispatchWebhook,
  emitContractSignedWebhook,
} from "@/inngest/functions/webhooks/dispatch";
import {
  deliverWebhook,
  retryDueWebhooks,
} from "@/inngest/functions/webhooks/deliver";

if (
  process.env.VERCEL_ENV === "production" &&
  !process.env.INNGEST_SIGNING_KEY?.trim()
) {
  throw new Error("INNGEST_SIGNING_KEY is required in production.");
}

export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: [
    notificationDispatch,
    dispatchWebhook,
    emitContractSignedWebhook,
    deliverWebhook,
    retryDueWebhooks,
    handlePaymentSucceeded,
    handlePaymentFailed,
    handleAccountUpdated,
    // Invoice PDF async generation
    generateInvoicePdf,
    retryFailedPdfs,
    processRecurringInvoices,
    issueRecurringInvoice,
    sendInvoicePaymentReminders,
    deliverInvoicePaymentReminder,
    // Contract signing pipeline
    processSignedContract,
    retryIncompleteSignedContracts,
    // AI project health analysis
    projectHealthNightlyAnalysis,
    singleProjectHealthAnalysis,
    generateWeeklyStatusDigests,
  ],
});
