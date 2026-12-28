// src/features/invoices/schemas.ts
// Shared validation schemas, business logic, and formatting utilities for invoices.
// Used on both client (InvoiceBuilder live preview) and server (actions, router).

import { z } from "zod";

// ─── Status & Currency Enums ──────────────────────────────────────────────────

export const INVOICE_STATUSES = ["draft", "sent", "paid", "overdue"] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];
export const PAYABLE_INVOICE_STATUSES = ["sent", "overdue"] as const;

export function utcInvoiceDay(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

export function effectiveInvoiceStatus<T extends string>(
  status: T,
  dueDate?: string | null,
  today = utcInvoiceDay(),
): T | "overdue" {
  return status === "sent" && dueDate && dueDate < today ? "overdue" : status;
}

export const MAX_INVOICE_LINE_ITEMS = 50;

export const CURRENCIES = ["USD", "EUR", "GBP", "CAD", "AUD"] as const;
export type Currency = (typeof CURRENCIES)[number];

export const STATUS_LABELS: Record<InvoiceStatus, string> = {
  draft: "Draft",
  sent: "Sent",
  paid: "Paid",
  overdue: "Overdue",
};

export const STATUS_COLORS: Record<
  InvoiceStatus,
  "secondary" | "default" | "outline" | "destructive"
> = {
  draft: "secondary",
  sent: "default",
  paid: "outline",
  overdue: "destructive",
};

// Valid state machine transitions
export const VALID_TRANSITIONS: Record<InvoiceStatus, InvoiceStatus[]> = {
  draft: ["sent"],
  sent: ["paid"],
  overdue: ["paid"],
  paid: [],
};

export function canTransition(
  current: InvoiceStatus,
  next: InvoiceStatus,
): boolean {
  return VALID_TRANSITIONS[current]?.includes(next) ?? false;
}

export function getNextStatus(current: InvoiceStatus): InvoiceStatus | null {
  const transitions = VALID_TRANSITIONS[current];
  return transitions.length > 0 ? (transitions[0] ?? null) : null;
}

export const NEXT_STATUS_LABELS: Record<InvoiceStatus, string | null> = {
  draft: "Mark as Sent",
  sent: "Mark as Paid",
  overdue: "Mark as Paid",
  paid: null,
};

// ─── Money Math Utilities ─────────────────────────────────────────────────────

/**
 * Formats an integer cents value to a human-readable currency string.
 * Uses integer arithmetic only — no float division for display.
 *
 * @example formatCents(1050, "USD") → "$10.50"
 */
export function formatCents(cents: number, currency: Currency = "USD"): string {
  if (!Number.isFinite(cents)) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
  }).format(cents / 100);
}

export interface LineItemInput {
  description: string;
  quantity: number;
  unitPriceCents: number;
}

export interface InvoiceTotals {
  subtotal: number; // integer cents
  tax: number; // integer cents
  total: number; // integer cents
}

export const MAX_INVOICE_CENTS = 2_147_483_647;
const invoiceDate = z.iso
  .date()
  .refine((value) => !value.startsWith("0000"), "Invalid calendar year");

// A valid line fits comfortably within the safe integer range even before division.
// Return a non-finite value for unsafe input so live forms can still show field errors.
export function lineTotalCents(quantity: number, unitPriceCents: number) {
  const numerator = Math.round(quantity * 100) * unitPriceCents;
  return Number.isSafeInteger(numerator + 50)
    ? Math.floor((numerator + 50) / 100)
    : Number.NaN;
}

/**
 * Deterministic invoice totals calculation.
 * Single source of truth — called identically on client (preview) and server (storage).
 * Uses integer arithmetic only to avoid floating-point precision loss.
 *
 * @param items Line items with quantity and unitPriceCents
 * @param taxRateBasisPoints Tax rate in basis points (e.g., 550 = 5.5%)
 * @returns { subtotal, tax, total } — all integer cents
 */
export function calculateTotals(
  items: LineItemInput[],
  taxRateBasisPoints: number,
): InvoiceTotals {
  const subtotal = items.reduce((acc, item) => {
    const lineTotal = lineTotalCents(item.quantity, item.unitPriceCents);
    return acc + lineTotal;
  }, 0);

  const numerator = subtotal * taxRateBasisPoints;
  const tax = Number.isSafeInteger(numerator + 5000)
    ? Math.floor((numerator + 5000) / 10000)
    : Number.NaN;
  const total = subtotal + tax;

  return { subtotal, tax, total };
}

// ─── Zod Schemas ──────────────────────────────────────────────────────────────

export const invoiceLineItemSchema = z.object({
  description: z
    .string()
    .min(1, "Description is required")
    .max(500, "Description must be at most 500 characters"),
  quantity: z
    .number()
    .positive("Quantity must be positive")
    .max(99_999_999.99, "Quantity cannot exceed 99,999,999.99")
    .multipleOf(0.01, "Quantity allows at most 2 decimal places"),
  unitPriceCents: z
    .number()
    .int("Unit price must be a whole number (cents)")
    .positive("Unit price must be positive")
    .max(MAX_INVOICE_CENTS, "Unit price cannot exceed 2,147,483,647 cents"),
});

export type InvoiceLineItemInput = z.infer<typeof invoiceLineItemSchema>;

export function validInvoiceAmounts(items: LineItemInput[], rate: number) {
  const totals = calculateTotals(items, rate);
  return (
    Number.isInteger(rate) &&
    rate >= 0 &&
    rate <= 10000 &&
    totals.total > 0 &&
    Object.values(totals).every(
      (cents) =>
        Number.isSafeInteger(cents) && cents >= 0 && cents <= MAX_INVOICE_CENTS,
    )
  );
}
const amountCheck = (data: {
  items: LineItemInput[];
  taxRateBasisPoints: number;
}) => validInvoiceAmounts(data.items, data.taxRateBasisPoints);
const amountError = {
  message: "Invoice total must be between 1 and 2,147,483,647 cents",
  path: ["items"],
};

export const createInvoiceSchema = z
  .object({
    clientId: z.uuid(),
    projectId: z.union([z.uuid(), z.literal("")]).optional(),
    currency: z.enum(CURRENCIES),
    taxRateBasisPoints: z
      .number()
      .int("Tax rate must be a whole number of basis points")
      .min(0, "Tax rate cannot be negative")
      .max(10000, "Tax rate cannot exceed 100%"),
    dueDate: invoiceDate.optional(),
    notes: z
      .string()
      .max(1000, "Notes must be at most 1000 characters")
      .optional(),
    items: z
      .array(invoiceLineItemSchema)
      .min(1, "At least one line item is required")
      .max(
        MAX_INVOICE_LINE_ITEMS,
        `Maximum ${MAX_INVOICE_LINE_ITEMS} line items allowed`,
      ),
  })
  .refine(amountCheck, amountError);

export type CreateInvoiceInput = z.infer<typeof createInvoiceSchema>;

export const editInvoiceSchema = z
  .object({
    id: z.string().uuid("Invalid invoice ID"),
    clientId: z.string().uuid("Invalid client ID"),
    projectId: z.string().uuid("Invalid project ID").optional().nullable(),
    currency: z.enum(CURRENCIES),
    taxRateBasisPoints: z
      .number()
      .int("Tax rate must be a whole number of basis points")
      .min(0, "Tax rate cannot be negative")
      .max(10000, "Tax rate cannot exceed 100%"),
    dueDate: invoiceDate.optional().nullable(),
    notes: z
      .string()
      .max(1000, "Notes must be at most 1000 characters")
      .optional()
      .nullable(),
    items: z
      .array(invoiceLineItemSchema)
      .min(1, "At least one line item is required")
      .max(
        MAX_INVOICE_LINE_ITEMS,
        `Maximum ${MAX_INVOICE_LINE_ITEMS} line items allowed`,
      ),
  })
  .refine(amountCheck, amountError);

export type EditInvoiceInput = z.infer<typeof editInvoiceSchema>;

export const updateInvoiceStatusSchema = z.strictObject({
  invoiceId: z
    .string()
    .uuid("Invalid invoice ID")
    .describe("UUID of the invoice to transition"),
  status: z
    .enum(["sent", "paid"] as const)
    .describe("Target status — only forward transitions allowed"),
});

export type UpdateInvoiceStatusInput = z.infer<
  typeof updateInvoiceStatusSchema
>;

export const updateInvoiceInputSchema = z.strictObject({
  id: updateInvoiceStatusSchema.shape.invoiceId,
  status: updateInvoiceStatusSchema.shape.status,
});

export type UpdateInvoiceInput = z.infer<typeof updateInvoiceInputSchema>;

// ─── List / filter input ──────────────────────────────────────────────────────

/** Filter inputs for the invoice list endpoint. */
export const listInvoicesSchema = z.object({
  search: z.string().trim().max(200).optional(),
  from: z.iso.datetime().optional(),
  to: z.iso.datetime().optional(),
  sortBy: z.enum(["issued", "number", "due", "amount"]).optional(),
  sortDir: z.enum(["asc", "desc"]).optional(),
  cursor: z
    .strictObject({
      createdAt: z.iso.datetime(),
      id: z.uuid(),
      sortValue: z.number().int().min(-2147483648).max(MAX_INVOICE_CENTS),
    })
    .optional(),
  status: z
    .enum(INVOICE_STATUSES)
    .optional()
    .describe("Filter by invoice status"),
  clientId: z
    .string()
    .uuid()
    .optional()
    .describe("Filter to a specific client UUID"),
  projectId: z
    .string()
    .uuid()
    .optional()
    .describe("Filter to a specific project UUID"),
});

export type ListInvoicesInput = z.infer<typeof listInvoicesSchema>;

// ─── Bulk delete ──────────────────────────────────────────────────────────────

export const deleteInvoicesSchema = z.object({
  invoiceIds: z
    .array(z.string().uuid())
    .min(1, "At least one invoice ID is required")
    .max(100, "Cannot delete more than 100 invoices at once")
    .describe("Array of invoice UUIDs to delete"),
});

export type DeleteInvoicesInput = z.infer<typeof deleteInvoicesSchema>;

// ─── Single invoice by ID ─────────────────────────────────────────────────────

export const invoiceIdSchema = z.object({
  id: z
    .string()
    .uuid("Invalid invoice ID")
    .describe("UUID of the target invoice"),
});

export type InvoiceIdInput = z.infer<typeof invoiceIdSchema>;

// ─── Project financials lookup ────────────────────────────────────────────────

export const projectFinancialsSchema = z.object({
  projectId: z
    .string()
    .uuid()
    .describe("UUID of the project to fetch financials for"),
});

export type ProjectFinancialsInput = z.infer<typeof projectFinancialsSchema>;
