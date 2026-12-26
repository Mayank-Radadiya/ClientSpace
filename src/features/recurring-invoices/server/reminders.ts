import { and, asc, desc, eq, gt, inArray } from "drizzle-orm";
import { withSystemRLS } from "@/db/createDrizzleClient";
import type { TransactionScope } from "@/db/rls";
import { clients, invoiceReminderLogs as logs, invoices } from "@/db/schema";
import { dateWithOffset } from "../recurrence";
import {
  reminderLabels,
  reminderStages,
  type ReminderCandidate,
  type ReminderStage,
} from "../schemas";
import {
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
const payableStatuses = ["sent", "overdue"] as const;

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
          inArray(invoices.status, payableStatuses),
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
        inArray(invoices.status, payableStatuses),
        eq(
          invoices.dueDate,
          dateWithOffset(data.today, stageOffsets[data.stage]),
        ),
      ),
    )
    .for("update");
  return invoice;
}

/** Reserve a stage before sending and append its receipt only after provider acceptance. */
export async function dispatchReminder(data: ReminderCandidate) {
  const claimType = `claim:${data.stage}`;
  const delivery = await withSystemRLS(async (tx) => {
    const invoice = await reminderInvoice(tx, data);
    if (!invoice) return null;
    const [existing] = await tx
      .select({ id: logs.id })
      .from(logs)
      .where(
        and(
          eq(logs.orgId, data.orgId),
          eq(logs.invoiceId, data.invoiceId),
          inArray(logs.reminderType, [claimType, data.stage]),
        ),
      )
      .limit(1);
    if (existing) return null;

    const to = await billingRecipient(tx, data.orgId, invoice.clientId);
    if (!to) return null;
    const client = getBillingEmailClient();

    // Logs are append-only. A committed claim also survives an unknown provider outcome.
    const [claim] = await tx
      .insert(logs)
      .values({
        orgId: data.orgId,
        invoiceId: data.invoiceId,
        reminderType: claimType,
        recipientEmail: to,
      })
      .onConflictDoNothing({ target: [logs.invoiceId, logs.reminderType] })
      .returning({ id: logs.id });
    return claim ? { to, client } : null;
  });
  if (!delivery) return false;

  return withSystemRLS(async (tx) => {
    // Hold the invoice lock through delivery so a concurrent payment cannot pass this check.
    const invoice = await reminderInvoice(tx, data);
    if (!invoice) return false;
    const to = await billingRecipient(tx, data.orgId, invoice.clientId);
    if (to !== delivery.to) return false;
    await sendBillingEmail(delivery.client, {
      orgId: data.orgId,
      invoiceId: data.invoiceId,
      to,
      subject: `Payment reminder for invoice #${invoice.number}`,
      text: `${reminderLabels[data.stage]} · Invoice #${invoice.number} · Due date ${invoice.dueDate}.`,
      key: `payment-reminder/${data.invoiceId}/${data.stage}`,
    });
    await tx
      .insert(logs)
      .values({
        orgId: data.orgId,
        invoiceId: data.invoiceId,
        reminderType: data.stage,
        recipientEmail: to,
      })
      .onConflictDoNothing({ target: [logs.invoiceId, logs.reminderType] });
    return true;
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
