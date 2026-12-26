import { z } from "zod";
import { MAX_INVOICE_LINE_ITEMS } from "@/features/invoices/schemas";

const entityId = z.string().uuid();
const entryDate = z.iso.date();
const scope = z.string().min(1).max(90).optional();
const page = z.number().int().min(1).max(100_000).default(1);
export const MAX_DB_INTEGER = 2_147_483_647;
export const MAX_TIME_DESCRIPTION_LENGTH = 500;

const entryFields = z.strictObject({
  projectId: entityId,
  milestoneId: entityId.nullable().optional(),
  description: z.string().trim().min(1).max(MAX_TIME_DESCRIPTION_LENGTH),
  durationMinutes: z.number().int().min(1).max(1440),
  hourlyRateCents: z.number().int().min(0).max(MAX_DB_INTEGER),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/, "Enter a three-letter uppercase currency code."),
  billable: z.boolean(),
  entryDate,
});

export const logEntryInput = entryFields;
export const updateEntryInput = entryFields.partial().extend({ id: entityId });
export const entryIdInput = z.strictObject({ id: entityId });
export const projectIdInput = z.strictObject({ projectId: entityId });
export const getProjectBurnInput = projectIdInput.extend({ scope });
export const budgetInput = projectIdInput.extend({
  budgetMinutes: z.number().int().min(0).max(MAX_DB_INTEGER).nullable(),
});
export const listProjectsInput = z.strictObject({
  scope,
  search: z.string().trim().max(100).optional(),
  page,
});
export const listEntriesInput = z
  .strictObject({
    scope,
    projectId: entityId.optional(),
    milestoneId: entityId.optional(),
    billed: z.boolean().optional(),
    billable: z.boolean().optional(),
    from: entryDate.optional(),
    to: entryDate.optional(),
    page,
    pageSize: z.number().int().min(1).max(100).default(25),
  })
  .refine(({ from, to }) => !from || !to || from <= to, {
    message: "The end date must be on or after the start date.",
    path: ["to"],
  });
export const convertInput = projectIdInput.extend({
  entryIds: z
    .array(entityId)
    .min(1)
    .max(MAX_INVOICE_LINE_ITEMS)
    .refine(
      (ids) => new Set(ids.map((id) => id.toLowerCase())).size === ids.length,
      "An entry can only be selected once.",
    ),
});
