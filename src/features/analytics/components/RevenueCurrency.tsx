"use client";

import { useState } from "react";
import { getCurrencies, type RevenueSeries } from "@/lib/analytics-format";

export function useRevenueCurrency(series: RevenueSeries) {
  const [selection, setSelection] = useState<string>();
  const currencies = getCurrencies(series);
  const currency =
    selection && currencies.includes(selection) ? selection : currencies[0];
  return {
    currencies,
    currency,
    setCurrency: setSelection,
    points: series.filter((point) => point.currency === currency),
  };
}

export function RevenueCurrency({
  currencies,
  currency,
  onChange,
}: {
  currencies: string[];
  currency?: string;
  onChange: (currency: string) => void;
}) {
  if (currencies.length < 2) return null;

  return (
    <select
      aria-label="Revenue currency"
      value={currency}
      onChange={(event) => onChange(event.target.value)}
      className="border-control bg-background enabled:hover:border-accent-blue focus-visible:outline-ring min-h-9 rounded-md border px-2.5 text-sm shadow-(--shadow-control) focus-visible:outline-2 focus-visible:outline-offset-2 pointer-coarse:min-h-11"
    >
      {currencies.map((code) => (
        <option key={code} value={code}>
          {code}
        </option>
      ))}
    </select>
  );
}
