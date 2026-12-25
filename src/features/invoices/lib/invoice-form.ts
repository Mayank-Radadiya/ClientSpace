export const INVOICE_DECIMAL_STEP = 0.01;

export function taxBasisPoints(value: string) {
  const percentage = Number(value);
  return Number.isFinite(percentage) ? Math.round(percentage * 100) : 0;
}

export function stepInvoiceQuantity(quantity: number, direction: -1 | 1) {
  const hundredths = Math.round(quantity * 100) + direction * 100;
  return Math.max(1, hundredths) / 100;
}
