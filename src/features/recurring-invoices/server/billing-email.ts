import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { TransactionScope } from "@/db/rls";
import { bouncedEmails, clients } from "@/db/schema";
import { getAppUrl } from "@/lib/app-url";
import { workspacePortalPath } from "@/lib/auth/portal-destination";
import { getResend } from "@/lib/resend/server";
import { activeBillingClient } from "./schedules";

const emailSchema = z.email().max(254);
const defaultSender = "ClientSpace <hello@clientspace.qzz.io>";

/** Resolve the mail client before consuming a durable delivery claim. */
export function getBillingEmailClient() {
  if (!process.env.RESEND_API_KEY?.trim()) {
    throw new Error("Invoice email delivery is not configured.");
  }
  return getResend();
}

/** Match the central email sender's permanent-bounce suppression for an active client. */
export async function billingRecipient(
  tx: TransactionScope,
  orgId: string,
  clientId: string,
) {
  const [client] = await tx
    .select({ email: clients.email })
    .from(clients)
    .where(and(activeBillingClient(orgId), eq(clients.id, clientId)))
    .for("share");
  const parsed = emailSchema.safeParse(client?.email.trim().toLowerCase());
  if (!parsed.success) return null;

  const [bounce] = await tx
    .select({ id: bouncedEmails.id })
    .from(bouncedEmails)
    .where(
      and(
        eq(bouncedEmails.email, parsed.data),
        eq(bouncedEmails.bounceType, "permanent"),
      ),
    )
    .limit(1);
  return bounce ? null : parsed.data;
}

/** Safe delivery classification; provider messages and credentials never escape. */
export class BillingEmailDeliveryError extends Error {
  constructor(readonly outcome: "retryable_failure" | "unknown") {
    super(
      outcome === "retryable_failure"
        ? "Invoice email was not accepted. Please try again shortly."
        : "Could not confirm invoice email delivery.",
    );
  }
}

/** Send a first-party invoice email through the authenticated workspace handoff. */
export async function sendBillingEmail(
  client: ReturnType<typeof getBillingEmailClient>,
  {
    orgId,
    invoiceId,
    to,
    subject,
    text,
    key,
  }: {
    orgId: string;
    invoiceId: string;
    to: string;
    subject: string;
    text: string;
    key: string;
  },
) {
  let url: string;
  try {
    url = getAppUrl(
      workspacePortalPath(orgId, `/portal/invoices/${invoiceId}`),
    );
  } catch {
    // No provider request has started, so retrying cannot duplicate a message.
    throw new BillingEmailDeliveryError("retryable_failure");
  }
  try {
    const { error } = await client.emails.send(
      {
        from:
          process.env.DEFAULT_FROM_EMAIL ??
          process.env.RESEND_FROM_EMAIL ??
          process.env.ONBOARDING_FROM_EMAIL ??
          process.env.INVITE_FROM_EMAIL ??
          defaultSender,
        to,
        subject,
        text: `${text}\n\nView invoice: ${url}`,
      },
      { idempotencyKey: key },
    );
    if (error) {
      const definitelyRejected = [400, 401, 403, 422, 429].includes(
        error.statusCode ?? 0,
      );
      throw new BillingEmailDeliveryError(
        definitelyRejected ? "retryable_failure" : "unknown",
      );
    }
  } catch (error) {
    if (error instanceof BillingEmailDeliveryError) throw error;
    // A dropped connection, timeout or server failure may follow acceptance.
    throw new BillingEmailDeliveryError("unknown");
  }
}
