import type { Currency } from "@/features/invoices/schemas";

export type CurrencyTotal = { currency: Currency; cents: number };

export function sumByCurrency(
  invoices: readonly { currency: Currency; amountCents: number }[],
): CurrencyTotal[] {
  const totals = new Map<Currency, number>();
  for (const { currency, amountCents } of invoices) {
    totals.set(currency, (totals.get(currency) ?? 0) + amountCents);
  }

  return [...totals]
    .sort(([left], [right]) => left.localeCompare(right, "en"))
    .map(([currency, cents]) => ({ currency, cents }));
}
