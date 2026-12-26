import { TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";
import { withSystemRLS } from "@/db/createDrizzleClient";
import type { SessionContext } from "@/db/rls";
import { notificationPreferences, organizations } from "@/db/schema";
import {
  DEFAULT_PREFERENCES,
  NOTIFICATION_EVENTS,
} from "@/features/notifications/events";
import {
  parseSlackWebhookUrl,
  postSlackWebhook,
} from "@/lib/security/slack-webhook";
import {
  invoicePaymentScope,
  withUnpaidInvoicePayment,
} from "@/lib/stripe/payment-intents";
import type { WebhookEventType } from "../events";
import type { WebhookEvent } from "./events";
import { encryptSlackDestination, readSlackDestination } from "./secrets";
import { requireWebhookAdmin } from "./subscriptions";

const preferenceKeys = {
  "file.approved": NOTIFICATION_EVENTS.ASSET_APPROVED,
  "file.changes_requested": NOTIFICATION_EVENTS.ASSET_CHANGES_REQUESTED,
  "contract.signed": NOTIFICATION_EVENTS.CONTRACT_SIGNED,
  "invoice.paid": NOTIFICATION_EVENTS.INVOICE_PAID,
  "invoice.payment_failed": NOTIFICATION_EVENTS.INVOICE_OVERDUE,
} satisfies Record<WebhookEventType, keyof typeof DEFAULT_PREFERENCES>;

async function savedDestination(ctx: SessionContext) {
  return withSystemRLS(async (tx) => {
    await requireWebhookAdmin(tx, ctx);
    // Phase 14 will deny direct column SELECT to members. All app reads are server-side.
    return tx.query.organizations.findFirst({
      where: eq(organizations.id, ctx.orgId),
      columns: { slackWebhookUrl: true },
    });
  });
}

/** Report whether the workspace has a Slack destination without disclosing the URL. */
export async function getSlackStatus(ctx: SessionContext) {
  const org = await savedDestination(ctx);
  return { connected: Boolean(org?.slackWebhookUrl) };
}

/** Save or clear the workspace's Slack destination after verifying an admin membership. */
export async function saveSlackWebhook(ctx: SessionContext, url: string) {
  const destination = url ? parseSlackWebhookUrl(url) : null;
  if (url && !destination)
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Enter a valid Slack incoming webhook URL.",
    });
  await withSystemRLS(async (tx) => {
    await requireWebhookAdmin(tx, ctx);
    let stored: string | null = null;
    if (destination) {
      try {
        stored = encryptSlackDestination(destination.href, ctx.orgId);
      } catch {
        throw new TRPCError({
          code: "SERVICE_UNAVAILABLE",
          message:
            "Slack settings are temporarily unavailable. Try again later.",
        });
      }
    }
    // The organization row's UPDATE policy is owner-only, so this scoped write is privileged.
    await tx
      .update(organizations)
      .set({
        slackWebhookUrl: stored,
        updatedAt: new Date(),
      })
      .where(eq(organizations.id, ctx.orgId));
  });
  return { ok: true };
}

/** Open and validate a stored Slack destination immediately before posting. */
export async function postSavedSlackWebhook(
  orgId: string,
  stored: string,
  payload: object,
) {
  const destination = parseSlackWebhookUrl(readSlackDestination(stored, orgId));
  if (!destination) throw new Error("Invalid Slack webhook URL.");
  await postSlackWebhook(destination.href, payload);
}

/** Send a test message to the saved Slack URL without returning the destination. */
export async function testSlackWebhook(ctx: SessionContext) {
  const org = await savedDestination(ctx);
  if (!org?.slackWebhookUrl)
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "Save a Slack webhook URL first.",
    });
  try {
    await postSavedSlackWebhook(ctx.orgId, org.slackWebhookUrl, {
      text: "ClientSpace Slack test message",
    });
  } catch {
    throw new TRPCError({
      code: "BAD_GATEWAY",
      message:
        "Slack could not receive the test message. Check the saved URL and try again.",
    });
  }
  return { ok: true };
}

/** Send one workspace alert using the owner's saved event preference and existing defaults. */
export async function sendSlackAlert(
  event: WebhookEvent,
  paymentIntentId?: unknown,
) {
  const preference = preferenceKeys[event.type];
  const destination = await withSystemRLS(async (tx) => {
    const org = await tx.query.organizations.findFirst({
      where: eq(organizations.id, event.orgId),
      columns: { slackWebhookUrl: true, ownerId: true },
    });
    if (!org?.slackWebhookUrl) return null;
    const row = await tx.query.notificationPreferences.findFirst({
      where: and(
        eq(notificationPreferences.orgId, event.orgId),
        eq(notificationPreferences.userId, org.ownerId),
      ),
      columns: { preferences: true },
    });
    const value = (
      row?.preferences as Record<string, { slack?: unknown }> | null
    )?.[preference]?.slack;
    const enabled =
      typeof value === "boolean"
        ? value
        : DEFAULT_PREFERENCES[preference].slack;
    return enabled ? org.slackWebhookUrl : null;
  });
  if (!destination) return "skipped";
  const post = async () => {
    try {
      await postSavedSlackWebhook(event.orgId, destination, {
        text: event.summary,
      });
      return "sent";
    } catch {
      return "failed";
    }
  };

  if (event.type !== "invoice.payment_failed") return post();
  const scope = invoicePaymentScope.safeParse({
    orgId: event.orgId,
    invoiceId: event.entityId,
    paymentIntentId,
  });
  if (!scope.success) return "skipped";
  return (await withUnpaidInvoicePayment(scope.data, post)) ?? "skipped";
}
