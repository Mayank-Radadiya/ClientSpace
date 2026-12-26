import { createHash } from "node:crypto";
import { and, asc, eq, gt, lte, sql } from "drizzle-orm";
import { NonRetriableError } from "inngest";
import { revalidateTag } from "next/cache";
import { withSystemRLS } from "@/db/createDrizzleClient";
import {
  invoiceLineItems,
  invoices,
  recurringInvoiceSchedules as schedules,
} from "@/db/schema";
import { calculateTotals } from "@/features/invoices/schemas";
import {
  claimInvoiceNumber,
  lockInvoiceNumbering,
} from "@/features/invoices/server/invoiceNumber";
import { advanceNextRun, dateWithOffset } from "../recurrence";
import type { Occurrence } from "../schemas";
import {
  billingRecipient,
  getBillingEmailClient,
  sendBillingEmail,
} from "./billing-email";
import {
  readScheduleFields,
  scheduleWhere,
  storeScheduleLines,
} from "./schedules";

const pageSize = 100;
const providerRetryWindowMs = 23 * 60 * 60 * 1000;

/** Share the same event identity for a cron dispatch and the manual trigger. */
export function occurrenceEvent(data: Occurrence) {
  return {
    id: `recurring-invoice:${data.scheduleId}:${data.nextRunAt}`,
    name: "billing/recurring-invoice.due" as const,
    data,
  };
}

function occurrenceInvoiceId(data: Occurrence) {
  // A replay after the database commit can recover the original draft for delivery.
  const hex = createHash("sha256")
    .update(occurrenceEvent(data).id)
    .digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function expireInvoiceCaches(orgId: string, invoiceId: string) {
  try {
    revalidateTag(`org-${orgId}-invoices`, { expire: 0 });
    revalidateTag(`org-${orgId}-invoice-${invoiceId}`, { expire: 0 });
  } catch {
    console.error("Could not refresh caches for a recurring invoice.");
  }
}

/** Find one batch of due schedule references for the cron to dispatch. */
export async function findDueOccurrences(now: Date, after?: string) {
  return withSystemRLS(async (tx) => {
    const due = await tx
      .select({
        orgId: schedules.orgId,
        scheduleId: schedules.id,
        nextRunAt: schedules.nextRunAt,
      })
      .from(schedules)
      .where(
        and(
          eq(schedules.active, true),
          lte(schedules.nextRunAt, now),
          after ? gt(schedules.id, after) : undefined,
        ),
      )
      .orderBy(asc(schedules.id))
      .limit(pageSize + 1);
    const occurrences = due
      .slice(0, pageSize)
      .map((row) => ({ ...row, nextRunAt: row.nextRunAt.toISOString() }));
    return {
      occurrences,
      cursor:
        due.length > pageSize ? occurrences.at(-1)?.scheduleId : undefined,
    };
  });
}

/** Lock the schedule and commit its invoice, lines, and advancement together. */
export async function issueOccurrence(data: Occurrence, now: Date) {
  const invoiceId = occurrenceInvoiceId(data);
  const issued = await withSystemRLS(async (tx) => {
    const [row] = await tx
      .select()
      .from(schedules)
      .where(scheduleWhere(data.orgId, data.scheduleId))
      .for("update");
    if (!row) return null;
    const [alreadyIssued] = await tx
      .select({ id: invoices.id })
      .from(invoices)
      .where(and(eq(invoices.orgId, data.orgId), eq(invoices.id, invoiceId)));
    if (alreadyIssued)
      return { invoiceId, autoSend: row.active && row.autoSend };
    if (
      !row.active ||
      row.nextRunAt.toISOString() !== data.nextRunAt ||
      row.nextRunAt > now
    )
      return null;

    const parsed = readScheduleFields(row);
    if (!parsed.success)
      throw new NonRetriableError(
        "Recurring invoice schedule needs correction.",
      );
    const {
      anchor,
      lineItems,
      cadence,
      intervalCount,
      dueDays,
      taxRateBp,
      notes,
      currency,
    } = parsed.data;

    await lockInvoiceNumbering(tx, data.orgId);
    const number = await claimInvoiceNumber(tx, data.orgId);
    // The shared allocator restores the authenticated role for its request callers.
    await tx.execute(sql`SET LOCAL ROLE service_role`);
    await tx.insert(invoices).values({
      id: invoiceId,
      orgId: data.orgId,
      clientId: row.clientId,
      projectId: row.projectId,
      number,
      status: "draft",
      currency,
      amountCents: calculateTotals(lineItems, taxRateBp).total,
      taxRateBasisPoints: taxRateBp,
      notes,
      dueDate: dateWithOffset(now, dueDays),
    });
    await tx.insert(invoiceLineItems).values(
      lineItems.map((line) => ({
        ...line,
        invoiceId,
        quantity: line.quantity.toString(),
      })),
    );
    await tx
      .update(schedules)
      .set({
        lastRunAt: now,
        nextRunAt: advanceNextRun(
          row.nextRunAt,
          cadence,
          intervalCount,
          now,
          anchor,
        ),
        lineItemsJson: storeScheduleLines(lineItems, anchor),
        updatedAt: now,
      })
      .where(scheduleWhere(data.orgId, data.scheduleId));

    return { invoiceId, autoSend: row.autoSend };
  });
  if (issued) expireInvoiceCaches(data.orgId, issued.invoiceId);
  return issued;
}

/** Recheck the current schedule and billable recipient before sending the committed draft. */
export async function sendRecurringInvoice(
  data: Occurrence,
  issued: NonNullable<Awaited<ReturnType<typeof issueOccurrence>>>,
) {
  if (!issued.autoSend || issued.invoiceId !== occurrenceInvoiceId(data))
    return false;
  const sent = await withSystemRLS(async (tx) => {
    const [schedule] = await tx
      .select({ autoSend: schedules.autoSend, active: schedules.active })
      .from(schedules)
      .where(scheduleWhere(data.orgId, data.scheduleId))
      .for("share");
    if (!schedule?.active || !schedule.autoSend) return false;

    const where = and(
      eq(invoices.orgId, data.orgId),
      eq(invoices.id, issued.invoiceId),
    );
    const [invoice] = await tx
      .select({
        clientId: invoices.clientId,
        status: invoices.status,
        number: invoices.number,
        amountCents: invoices.amountCents,
        currency: invoices.currency,
        dueDate: invoices.dueDate,
        createdAt: invoices.createdAt,
      })
      .from(invoices)
      .where(where)
      .for("update");
    if (!invoice) return false;
    if (invoice.status === "sent") return true;
    if (
      invoice.status !== "draft" ||
      Date.now() - invoice.createdAt.getTime() >= providerRetryWindowMs
    )
      return false;

    const to = await billingRecipient(tx, data.orgId, invoice.clientId);
    if (!to) return false;
    const amount = new Intl.NumberFormat("en", {
      style: "currency",
      currency: invoice.currency,
    }).format(invoice.amountCents / 100);
    await sendBillingEmail(getBillingEmailClient(), {
      orgId: data.orgId,
      invoiceId: issued.invoiceId,
      to,
      subject: `Invoice #${invoice.number}`,
      text: `Invoice #${invoice.number} for ${amount} is due on ${invoice.dueDate}.`,
      key: `recurring-invoice/${issued.invoiceId}`,
    });
    await tx
      .update(invoices)
      .set({ status: "sent", updatedAt: new Date() })
      .where(where);
    return true;
  });
  if (sent) expireInvoiceCaches(data.orgId, issued.invoiceId);
  return sent;
}
