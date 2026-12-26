import { z } from "zod";
import {
  calculateTotals,
  CURRENCIES,
  invoiceLineItemSchema,
  MAX_INVOICE_LINE_ITEMS,
} from "@/features/invoices/schemas";
import { cadences } from "./recurrence";

const maxDbInt = 2_147_483_647;
export const reminderStages = [
  "due_soon_3d",
  "due_today",
  "overdue_7d",
  "overdue_14d",
] as const;
export type ReminderStage = (typeof reminderStages)[number];
export const reminderLabels: Record<ReminderStage, string> = {
  due_soon_3d: "Due in 3 days",
  due_today: "Due today",
  overdue_7d: "7 days overdue",
  overdue_14d: "14 days overdue",
};

export const scheduleLineItems = z
  .array(
    invoiceLineItemSchema.strict().extend({
      quantity: invoiceLineItemSchema.shape.quantity.max(10_000),
      unitPriceCents: invoiceLineItemSchema.shape.unitPriceCents.max(maxDbInt),
    }),
  )
  .min(1)
  .max(MAX_INVOICE_LINE_ITEMS);

const scoped = { scope: z.string().max(120).optional() };
const currency = z.enum(CURRENCIES);
const nextRunAt = z.iso.datetime();
export const paginationInput = z.strictObject({
  ...scoped,
  page: z.number().int().min(0).max(10_000).default(0),
});
const scheduleFields = z.strictObject({
  title: z.string().trim().min(1).max(120),
  clientId: z.uuid(),
  projectId: z.uuid().nullable(),
  currency,
  cadence: z.enum(cadences),
  intervalCount: z.number().int().min(1).max(1_000),
  nextRunAt,
  dueDays: z.number().int().min(0).max(3_650),
  taxRateBp: z.number().int().min(0).max(10_000),
  notes: z.string().trim().max(2_000).nullable(),
  lineItems: scheduleLineItems,
  autoSend: z.boolean(),
});

/** Enforce the invoice table's cent limit on both inputs and persisted schedules. */
export function isSupportedTotal(input: {
  lineItems: z.infer<typeof scheduleLineItems>;
  taxRateBp: number;
}) {
  const { total } = calculateTotals(input.lineItems, input.taxRateBp);
  return total > 0 && total <= maxDbInt;
}

const totalError = {
  error: "The invoice total must be between 1 and 2,147,483,647 cents.",
  path: ["lineItems"],
};
export const persistedSchedule = scheduleFields.refine(
  isSupportedTotal,
  totalError,
);
export const createScheduleInput = scheduleFields
  .extend(scoped)
  .refine(isSupportedTotal, totalError);
export const scheduleIdInput = z.strictObject({ ...scoped, id: z.uuid() });
export const updateScheduleInput = scheduleFields
  .extend(scheduleIdInput.shape)
  .refine(isSupportedTotal, totalError);
export const toggleScheduleInput = scheduleIdInput.extend({
  active: z.boolean(),
});
export const runScheduleInput = scheduleIdInput.extend({
  nextRunAt,
  preview: z.boolean(),
});
export const targetsInput = z.strictObject({
  ...scoped,
  clientId: z.uuid().optional(),
  projectId: z.uuid().optional(),
  clientSearch: z.string().trim().max(100).default(""),
  projectSearch: z.string().trim().max(100).default(""),
});

export const occurrenceInput = z.strictObject({
  orgId: z.uuid(),
  scheduleId: z.uuid(),
  nextRunAt,
});
export const reminderInput = z.strictObject({
  invoiceId: z.uuid(),
  orgId: z.uuid(),
  stage: z.enum(reminderStages),
  today: z.iso.date(),
});
export type ScheduleFields = z.infer<typeof scheduleFields>;
export type Occurrence = z.infer<typeof occurrenceInput>;
export type ReminderCandidate = z.infer<typeof reminderInput>;
