import { and, asc, desc, eq, gt, inArray } from "drizzle-orm";
import { withSystemRLS } from "@/db/createDrizzleClient";
import type { TransactionScope } from "@/db/rls";
import { clients, invoiceReminderLogs as logs, invoices } from "@/db/schema";
import { PAYABLE_INVOICE_STATUSES } from "@/features/invoices/schemas";
import { dateWithOffset } from "../recurrence";
import {
  reminderLabels,
  reminderStages,
  type ReminderCandidate,
  type ReminderStage,
} from "../schemas";
import {
  BillingEmailDeliveryError,
  billingRecipient,
  getBillingEmailClient,
  sendBillingEmail,
} from "./billing-email";

export const reminderBatchSize = 100;
const historyPageSize = 20;
const stageOffsets: Record<ReminderStage, number> = {
  due_soon_3d: 3,
  due_today: 0,
  overdue_7d: -7,
  overdue_14d: -14,
};

/** Find a page of invoices due for one of the four UTC reminder stages. */
export async function findReminderCandidates(today: string, after?: string) {
  const dueDates = new Map(
    reminderStages.map((stage) => [
      dateWithOffset(today, stageOffsets[stage]),
      stage,
    ]),
  );
  return withSystemRLS(async (tx) => {
    const rows = await tx
      .select({
        invoiceId: invoices.id,
        orgId: invoices.orgId,
        dueDate: invoices.dueDate,
      })
      .from(invoices)
      .innerJoin(
        clients,
        and(
          eq(clients.id, invoices.clientId),
          eq(clients.orgId, invoices.orgId),
        ),
      )
      .where(
        and(
          inArray(invoices.status, PAYABLE_INVOICE_STATUSES),
          inArray(invoices.dueDate, [...dueDates.keys()]),
          after ? gt(invoices.id, after) : undefined,
        ),
      )
      .orderBy(asc(invoices.id))
      .limit(reminderBatchSize);

    return rows.flatMap(({ invoiceId, orgId, dueDate }) => {
      const stage = dueDate ? dueDates.get(dueDate) : undefined;
      return stage ? [{ invoiceId, orgId, stage, today }] : [];
    });
  });
}

async function reminderInvoice(tx: TransactionScope, data: ReminderCandidate) {
  const [invoice] = await tx
    .select({
      number: invoices.number,
      dueDate: invoices.dueDate,
      clientId: invoices.clientId,
    })
    .from(invoices)
    .where(
      and(
        eq(invoices.id, data.invoiceId),
        eq(invoices.orgId, data.orgId),
        inArray(invoices.status, PAYABLE_INVOICE_STATUSES),
        eq(
          invoices.dueDate,
          dateWithOffset(data.today, stageOffsets[data.stage]),
        ),
      ),
    )
    .for("update");
  return invoice;
}

export type ReminderDeliveryStatus =
  | "sent"
  | "skipped"
  | "retryable_failure"
  | "unknown";
const maxDeliveryAttempts = 3;
const idempotencyWindowMs = 24 * 60 * 60 * 1000;

/** Reserve each attempt durably; only definite rejection permits another attempt. */
export async function dispatchReminder(
  data: ReminderCandidate,
): Promise<ReminderDeliveryStatus> {
  const claimType = `claim:${data.stage}`;
  const attemptType = (attempt: number) =>
    attempt === 1 ? claimType : `attempt:${data.stage}:${attempt}`;
  const failureType = (attempt: number) => `failed:${data.stage}:${attempt}`;
  const unknownType = (attempt: number) => `unknown:${data.stage}:${attempt}`;
  const stageTypes = [
    data.stage,
    ...[1, 2, 3].flatMap((attempt) => [
      attemptType(attempt),
      failureType(attempt),
      unknownType(attempt),
    ]),
  ];
  const delivery = await withSystemRLS(
    async (
      tx,
    ): Promise<
      | { status: ReminderDeliveryStatus }
      | {
          to: string;
          client: ReturnType<typeof getBillingEmailClient>;
          attempt: number;
          claimedAt: Date;
        }
    > => {
      const invoice = await reminderInvoice(tx, data);
      if (!invoice) return { status: "skipped" } as const;
      const history = await tx
        .select({
          reminderType: logs.reminderType,
          recipientEmail: logs.recipientEmail,
          sentAt: logs.sentAt,
        })
        .from(logs)
        .where(
          and(
            eq(logs.orgId, data.orgId),
            eq(logs.invoiceId, data.invoiceId),
            inArray(logs.reminderType, stageTypes),
          ),
        );
      if (history.some((log) => log.reminderType === data.stage))
        return { status: "skipped" } as const;
      const claim = history.find((log) => log.reminderType === claimType);
      let attempt = 1;
      if (claim) {
        const previousAttempt = history.some(
          (log) => log.reminderType === attemptType(3),
        )
          ? 3
          : history.some((log) => log.reminderType === attemptType(2))
            ? 2
            : 1;
        // A committed attempt without definite rejection includes crashes during send.
        if (
          !history.some(
            (log) => log.reminderType === failureType(previousAttempt),
          )
        )
          return { status: "unknown" } as const;
        if (
          previousAttempt >= maxDeliveryAttempts ||
          Date.now() - claim.sentAt.getTime() >= idempotencyWindowMs
        )
          return { status: "skipped" } as const;
        attempt = previousAttempt + 1;
      }
      const to = await billingRecipient(tx, data.orgId, invoice.clientId);
      if (!to || (claim && claim.recipientEmail !== to))
        return { status: "skipped" } as const;
      const client = getBillingEmailClient();
      const [reserved] = await tx
        .insert(logs)
        .values({
          orgId: data.orgId,
          invoiceId: data.invoiceId,
          reminderType: attemptType(attempt),
          recipientEmail: to,
        })
        .onConflictDoNothing({ target: [logs.invoiceId, logs.reminderType] })
        .returning({ sentAt: logs.sentAt });
      return reserved
        ? { to, client, attempt, claimedAt: claim?.sentAt ?? reserved.sentAt }
        : ({ status: "unknown" } as const);
    },
  );
  if ("status" in delivery) return delivery.status;

  return withSystemRLS(async (tx) => {
    // Hold the invoice lock through delivery and recheck the original recipient.
    const invoice = await reminderInvoice(tx, data);
    if (!invoice) return "skipped";
    const to = await billingRecipient(tx, data.orgId, invoice.clientId);
    if (
      to !== delivery.to ||
      Date.now() - delivery.claimedAt.getTime() >= idempotencyWindowMs
    )
      return "skipped";
    let receipt: string = data.stage;
    let status: ReminderDeliveryStatus = "sent";
    try {
      await sendBillingEmail(delivery.client, {
        orgId: data.orgId,
        invoiceId: data.invoiceId,
        to,
        subject: `Payment reminder for invoice #${invoice.number}`,
        text: `${reminderLabels[data.stage]} · Invoice #${invoice.number} · Due date ${invoice.dueDate}.`,
        key: `payment-reminder/${data.invoiceId}/${data.stage}`,
      });
    } catch (error) {
      const definite =
        error instanceof BillingEmailDeliveryError &&
        error.outcome === "retryable_failure";
      receipt = definite
        ? failureType(delivery.attempt)
        : unknownType(delivery.attempt);
      status = definite
        ? delivery.attempt < maxDeliveryAttempts
          ? "retryable_failure"
          : "skipped"
        : "unknown";
    }
    // Catch delivery errors inside the transaction so failure/unknown markers commit.
    await tx
      .insert(logs)
      .values({
        orgId: data.orgId,
        invoiceId: data.invoiceId,
        reminderType: receipt,
        recipientEmail: to,
      })
      .onConflictDoNothing({ target: [logs.invoiceId, logs.reminderType] });
    return status;
  });
}

/** Show confirmed deliveries only, joined to invoice numbers within this workspace. */
export async function listReminderHistory(
  tx: TransactionScope,
  orgId: string,
  page: number,
) {
  const rows = await tx
    .select({
      id: logs.id,
      invoiceId: logs.invoiceId,
      invoiceNumber: invoices.number,
      reminderType: logs.reminderType,
      recipientEmail: logs.recipientEmail,
      sentAt: logs.sentAt,
    })
    .from(logs)
    .innerJoin(
      invoices,
      and(eq(invoices.id, logs.invoiceId), eq(invoices.orgId, orgId)),
    )
    .where(
      and(eq(logs.orgId, orgId), inArray(logs.reminderType, reminderStages)),
    )
    .orderBy(desc(logs.sentAt), desc(logs.id))
    .limit(historyPageSize + 1)
    .offset(page * historyPageSize);
  return {
    reminders: rows.slice(0, historyPageSize),
    hasMore: rows.length > historyPageSize,
  };
}
