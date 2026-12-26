import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, ilike, ne, or } from "drizzle-orm";
import type { TransactionScope } from "@/db/rls";
import {
  clients,
  projects,
  recurringInvoiceSchedules as schedules,
} from "@/db/schema";
import { calculateTotals } from "@/features/invoices/schemas";
import { z } from "zod";
import {
  calendarAnchor,
  dateWithOffset,
  type CalendarAnchor,
} from "../recurrence";
import {
  persistedSchedule,
  scheduleLineItems,
  type ScheduleFields,
} from "../schemas";

const pageSize = 20;
const optionsLimit = 50;
type ScheduleRow = typeof schedules.$inferSelect;

const storedFirstLine = z.looseObject({
  recurrenceAnchor: z
    .union([z.number().int().min(1).max(31), z.literal("month-end")])
    .optional(),
});

/** Keep the calendar anchor in the existing JSON array and strip it from invoice lines. */
export function storeScheduleLines(
  lineItems: ScheduleFields["lineItems"],
  anchor: CalendarAnchor,
) {
  return lineItems.map((line, index) =>
    index === 0 ? { ...line, recurrenceAnchor: anchor } : line,
  );
}

/** Read the anchor alongside strictly validated lines, including older arrays without metadata. */
export function readScheduleLines(value: unknown) {
  const lines = Array.isArray(value) ? value : [];
  const first = storedFirstLine.safeParse(lines[0]);
  if (!first.success)
    return { items: scheduleLineItems.safeParse(value), anchor: undefined };
  const { recurrenceAnchor: anchor, ...line } = first.data;
  return {
    items: scheduleLineItems.safeParse([line, ...lines.slice(1)]),
    anchor,
  };
}

/** Apply the same client eligibility rules to schedule inputs and delivery. */
export function activeBillingClient(orgId: string) {
  return and(
    eq(clients.orgId, orgId),
    eq(clients.status, "active"),
    ne(clients.lifecycleStatus, "archived"),
  );
}

/** Build a tenant-scoped predicate for a schedule ID. */
export function scheduleWhere(orgId: string, id: string) {
  return and(eq(schedules.orgId, orgId), eq(schedules.id, id));
}

/** Use the same missing-record response for foreign and nonexistent schedules. */
export function requireSchedule<T>(row: T | undefined): T {
  if (!row)
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Schedule not found in this workspace.",
    });
  return row;
}

/** Verify that the selected client and optional project can be billed together. */
export async function checkScheduleTargets(
  tx: TransactionScope,
  orgId: string,
  { clientId, projectId }: Pick<ScheduleFields, "clientId" | "projectId">,
) {
  const [client] = await tx
    .select({ id: clients.id })
    .from(clients)
    .where(and(activeBillingClient(orgId), eq(clients.id, clientId)))
    .for("share");
  if (!client) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Choose an active client in this workspace.",
    });
  }
  if (!projectId) return;
  const [project] = await tx
    .select({ id: projects.id })
    .from(projects)
    .where(
      and(
        eq(projects.orgId, orgId),
        eq(projects.id, projectId),
        eq(projects.clientId, clientId),
      ),
    )
    .for("share");
  if (!project)
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Choose a project for this client.",
    });
}

/** Translate validated form fields into the existing schedule storage columns. */
export function scheduleValues(
  {
    title,
    clientId,
    projectId,
    currency,
    cadence,
    intervalCount,
    nextRunAt,
    dueDays,
    taxRateBp,
    notes,
    lineItems,
    autoSend,
  }: ScheduleFields,
  anchor = calendarAnchor(new Date(nextRunAt)),
) {
  return {
    title,
    clientId,
    projectId,
    currency,
    cadence,
    intervalCount,
    nextRunAt: new Date(nextRunAt),
    dueDays,
    taxRateBp,
    notes,
    lineItemsJson: storeScheduleLines(lineItems, anchor),
    autoSend,
    updatedAt: new Date(),
  };
}

/** Validate persisted schedule data before using it to calculate or issue invoices. */
export function readScheduleFields(row: ScheduleRow) {
  const { items, anchor } = readScheduleLines(row.lineItemsJson);
  if (!items.success) return items;
  const fields = persistedSchedule.safeParse({
    title: row.title,
    clientId: row.clientId,
    projectId: row.projectId,
    currency: row.currency,
    cadence: row.cadence,
    intervalCount: row.intervalCount,
    nextRunAt: row.nextRunAt.toISOString(),
    dueDays: row.dueDays,
    taxRateBp: row.taxRateBp,
    notes: row.notes,
    lineItems: items.data,
    autoSend: row.autoSend,
  });
  if (!fields.success) return fields;
  return {
    success: true as const,
    data: { ...fields.data, anchor: anchor ?? calendarAnchor(row.nextRunAt) },
  };
}

/** Preview the amount and payment terms that issuance would use. */
export function previewSchedule(row: ScheduleRow, now: Date) {
  const parsed = readScheduleFields(row);
  if (!parsed.success) {
    throw new TRPCError({
      code: "CONFLICT",
      message: "Edit this schedule to fix its invoice details.",
    });
  }
  const { lineItems, taxRateBp, dueDays, currency } = parsed.data;
  const { total } = calculateTotals(lineItems, taxRateBp);
  return {
    total,
    currency,
    dueDate: dateWithOffset(now, dueDays),
    canRun: row.active && row.nextRunAt <= now,
  };
}

/** List schedules and their client/project names with the workspace filter applied to each join. */
export async function listSchedules(
  tx: TransactionScope,
  orgId: string,
  page: number,
) {
  const rows = await tx
    .select({
      schedule: {
        id: schedules.id,
        title: schedules.title,
        cadence: schedules.cadence,
        intervalCount: schedules.intervalCount,
        currency: schedules.currency,
        nextRunAt: schedules.nextRunAt,
        lastRunAt: schedules.lastRunAt,
        clientId: schedules.clientId,
        projectId: schedules.projectId,
        active: schedules.active,
        dueDays: schedules.dueDays,
        taxRateBp: schedules.taxRateBp,
        notes: schedules.notes,
        autoSend: schedules.autoSend,
        lineItemsJson: schedules.lineItemsJson,
      },
      clientName: clients.companyName,
      contactName: clients.contactName,
      projectName: projects.name,
    })
    .from(schedules)
    .innerJoin(
      clients,
      and(eq(clients.id, schedules.clientId), eq(clients.orgId, orgId)),
    )
    .leftJoin(
      projects,
      and(eq(projects.id, schedules.projectId), eq(projects.orgId, orgId)),
    )
    .where(eq(schedules.orgId, orgId))
    .orderBy(desc(schedules.updatedAt), asc(schedules.id))
    .limit(pageSize + 1)
    .offset(page * pageSize);

  return {
    schedules: rows
      .slice(0, pageSize)
      .map(({ schedule, clientName, contactName, projectName }) => {
        const { lineItemsJson, ...data } = schedule;
        const { items } = readScheduleLines(lineItemsJson);
        return {
          ...data,
          nextRunAt: schedule.nextRunAt.toISOString(),
          lastRunAt: schedule.lastRunAt?.toISOString() ?? null,
          clientName: clientName ?? contactName ?? "Client",
          projectName,
          lineItems: items.success ? items.data : [],
        };
      }),
    hasMore: rows.length > pageSize,
  };
}

/** Return scoped client and project options for the selected billing client. */
export async function listTargets(
  tx: TransactionScope,
  orgId: string,
  {
    clientId,
    projectId,
    clientSearch,
    projectSearch,
  }: {
    clientId?: string;
    projectId?: string;
    clientSearch: string;
    projectSearch: string;
  },
) {
  const clientOptions = await tx
    .select({
      id: clients.id,
      name: clients.companyName,
      contact: clients.contactName,
      email: clients.email,
    })
    .from(clients)
    .where(
      and(
        activeBillingClient(orgId),
        or(
          clientId ? eq(clients.id, clientId) : undefined,
          ilike(clients.companyName, `%${clientSearch}%`),
          ilike(clients.contactName, `%${clientSearch}%`),
          ilike(clients.email, `%${clientSearch}%`),
        ),
      ),
    )
    .orderBy(
      clientId ? desc(eq(clients.id, clientId)) : asc(clients.companyName),
      asc(clients.companyName),
      asc(clients.id),
    )
    .limit(optionsLimit);

  const projectOptions = clientId
    ? await tx
        .select({ id: projects.id, name: projects.name })
        .from(projects)
        .where(
          and(
            eq(projects.orgId, orgId),
            eq(projects.clientId, clientId),
            or(
              projectId ? eq(projects.id, projectId) : undefined,
              ilike(projects.name, `%${projectSearch}%`),
            ),
          ),
        )
        .orderBy(
          projectId ? desc(eq(projects.id, projectId)) : asc(projects.name),
          asc(projects.name),
          asc(projects.id),
        )
        .limit(optionsLimit)
    : [];

  return {
    clients: clientOptions.map(({ id, name, contact, email }) => ({
      id,
      label: name ?? contact ?? email,
    })),
    projects: projectOptions,
  };
}
