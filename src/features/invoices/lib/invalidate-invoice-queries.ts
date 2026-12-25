import type { trpc } from "@/lib/trpc/client";

export async function invalidateInvoiceQueries(
  utils: ReturnType<typeof trpc.useUtils>,
  invoiceId?: string,
) {
  // The route refresh supplies authoritative rows and PDF state after a write.
  const filters = { refetchType: "none" } as const;
  await Promise.all([
    utils.invoices.list.invalidate(undefined, filters),
    utils.invoice.getAll.invalidate(undefined, filters),
    utils.invoice.getByProject.invalidate(undefined, filters),
    utils.invoice.getProjectFinancials.invalidate(undefined, filters),
    ...(invoiceId
      ? [
          utils.invoices.byId.invalidate({ id: invoiceId }, filters),
          utils.invoice.getById.invalidate({ id: invoiceId }, filters),
        ]
      : []),
  ]);
}
