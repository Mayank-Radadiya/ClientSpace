import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getSessionContext } from "@/lib/auth/session";
import { InvoicePaymentConflict } from "@/lib/stripe/payment-intents";
import {
  bulkUpdateInvoiceStatus,
  createInvoice,
  deleteInvoices,
  updateInvoice,
  updateInvoiceStatus,
} from "./actions";
import {
  createInvoiceInDb,
  deleteInvoicesInDb,
  InvoiceMutationConflict,
  updateInvoiceInDb,
  updateInvoiceStatusInDb,
} from "./mutations";

const invoiceId = "10000000-0000-4000-8000-000000000001";
const input = {
  clientId: "10000000-0000-4000-8000-000000000002",
  currency: "USD" as const,
  taxRateBasisPoints: 0,
  items: [{ description: "Consulting", quantity: 1, unitPriceCents: 100 }],
};

const limit = vi.hoisted(() => vi.fn());
vi.mock("@/lib/redis", () => ({
  getMutationRateLimiter: () => ({ limit }),
}));
vi.mock("@/lib/auth/session", () => ({ getSessionContext: vi.fn() }));
vi.mock("@/db/createDrizzleClient", () => ({
  withRLS: async (
    _ctx: unknown,
    callback: (tx: typeof preflightTransaction) => Promise<unknown>,
  ) => callback(preflightTransaction),
}));
vi.mock("./mutations", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./mutations")>()),
  createInvoiceInDb: vi.fn(),
  updateInvoiceInDb: vi.fn(),
  updateInvoiceStatusInDb: vi.fn(),
  deleteInvoicesInDb: vi.fn(),
}));

const preflightTransaction = {
  query: {
    organizations: { findFirst: async () => ({ plan: "pro" }) },
    clients: { findFirst: async () => ({ id: input.clientId }) },
    invoices: {
      findFirst: async () => ({ id: invoiceId, status: "draft" }),
    },
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.invalid");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "fixture");
  limit.mockResolvedValue({ success: true });
  vi.mocked(getSessionContext).mockResolvedValue({
    orgId: "org",
    userId: "owner",
    role: "owner",
    availableOrgs: [],
  });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

it.each([
  {
    operation: "create",
    write: createInvoiceInDb,
    submit: () => createInvoice(input),
    error: "Failed to save invoice. Please try again.",
  },
  {
    operation: "edit",
    write: updateInvoiceInDb,
    submit: () => updateInvoice({ ...input, id: invoiceId }),
    error: "Failed to update invoice. Please try again.",
  },
  {
    operation: "change status",
    write: updateInvoiceStatusInDb,
    submit: () => updateInvoiceStatus({ invoiceId, status: "sent" }),
    error: "Failed to update invoice status.",
  },
  {
    operation: "delete",
    write: deleteInvoicesInDb,
    submit: () => deleteInvoices([invoiceId]),
    error: "Failed to delete invoices.",
  },
])(
  "returns a safe error when invoice $operation throws",
  async ({ write, submit, error }) => {
    vi.mocked(write).mockRejectedValueOnce(
      new Error("select * from invoices where token = secret_param"),
    );

    await expect(submit()).resolves.toEqual({ error });
  },
);

it("hides unknown messages even when wrapped in a payment conflict", async () => {
  vi.mocked(updateInvoiceInDb).mockRejectedValueOnce(
    new InvoicePaymentConflict("Processor error for secret_param"),
  );

  await expect(updateInvoice({ ...input, id: invoiceId })).resolves.toEqual({
    error: "Failed to update invoice. Please try again.",
  });
});

it("preserves the in-progress payment conflict when editing an invoice", async () => {
  vi.mocked(updateInvoiceInDb).mockRejectedValueOnce(
    new InvoicePaymentConflict(
      "This invoice has a payment in progress or already completed.",
    ),
  );

  await expect(updateInvoice({ ...input, id: invoiceId })).resolves.toEqual({
    error: "This invoice has a payment in progress or already completed.",
  });
});

it("preserves the state conflict when an invoice changes after preflight", async () => {
  vi.mocked(updateInvoiceStatusInDb).mockRejectedValueOnce(
    new InvoiceMutationConflict(
      'Cannot transition invoice from "paid" to "sent".',
    ),
  );

  await expect(
    updateInvoiceStatus({ invoiceId, status: "sent" }),
  ).resolves.toEqual({
    error: 'Cannot transition invoice from "paid" to "sent".',
  });
});

it("preserves the conflict when trying to delete a paid invoice", async () => {
  vi.mocked(deleteInvoicesInDb).mockRejectedValueOnce(
    new InvoiceMutationConflict("Paid invoices cannot be deleted."),
  );

  await expect(deleteInvoices([invoiceId])).resolves.toEqual({
    error: "Paid invoices cannot be deleted.",
  });
});

it("returns the safe paid invoice edit conflict after settlement", async () => {
  const message =
    "Paid invoices cannot be edited. Create a new invoice or draft adjustment instead.";
  vi.mocked(updateInvoiceInDb).mockRejectedValueOnce(
    new InvoiceMutationConflict(message),
  );
  await expect(updateInvoice({ ...input, id: invoiceId })).resolves.toEqual({
    error: message,
  });
});

it.each([0, 101])(
  "rejects bulk status updates with %s invoice IDs",
  async (size) => {
    const invoiceIds = Array.from({ length: size }, () => invoiceId);
    await expect(
      bulkUpdateInvoiceStatus({ invoiceIds, status: "sent" }),
    ).resolves.toMatchObject({
      updatedIds: [],
      error: "Invalid or unauthorized invoice selection.",
    });
    expect(updateInvoiceStatusInDb).not.toHaveBeenCalled();
  },
);

it.each([
  () => createInvoice(input),
  () => updateInvoice({ ...input, id: invoiceId }),
  () => updateInvoiceStatus({ invoiceId, status: "sent" }),
  () => bulkUpdateInvoiceStatus({ invoiceIds: [invoiceId], status: "sent" }),
  () => deleteInvoices([invoiceId]),
])("blocks invoice writes when the user quota is exhausted", async (submit) => {
  limit.mockResolvedValue({ success: false });
  await expect(submit()).resolves.toMatchObject({
    error: expect.stringMatching(/too many/i),
  });
  expect(limit).toHaveBeenCalledWith("owner");
});
