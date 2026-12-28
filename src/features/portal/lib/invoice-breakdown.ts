import { calculateTotals } from "@/features/invoices/schemas";

export function getInvoiceBreakdown(
  amount: number,
  rate: number,
  items: Array<{
    quantity: string | number;
    unitPriceCents: number;
    description?: string;
  }>,
) {
  if (items.length === 0) {
    // Legacy invoices may only have a tax-inclusive payable amount.
    const subtotal = Math.round((amount * 10000) / (10000 + rate));
    return { subtotal, tax: amount - subtotal, adjustment: 0 };
  }
  const totals = calculateTotals(
    items.map((item) => ({
      ...item,
      quantity: Number(item.quantity),
      description: item.description ?? "",
    })),
    rate,
  );
  return {
    subtotal: totals.subtotal,
    tax: totals.tax,
    adjustment: amount - totals.total,
  };
}

export function formatTaxRate(basisPoints: number) {
  return new Intl.NumberFormat("en-US", {
    style: "percent",
    maximumFractionDigits: 2,
  }).format(basisPoints / 10000);
}
