import React from "react";
import type { DigestCopy } from "../schemas";

export function DigestContent({ summaryMarkdown, changeOrders }: DigestCopy) {
  return (
    <div className="min-w-0 space-y-5 text-sm wrap-anywhere">
      <section className="space-y-2">
        <h3 className="text-foreground font-medium">Summary</h3>
        <p className="text-muted-foreground whitespace-pre-wrap">
          {summaryMarkdown}
        </p>
      </section>
      <section className="space-y-2">
        <h3 className="text-foreground font-medium">Change orders</h3>
        {changeOrders.length ? (
          <ul className="text-muted-foreground list-disc space-y-1 pl-5">
            {changeOrders.map((item, index) => (
              <li key={index} className="whitespace-pre-wrap">
                {item}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">No change orders recorded.</p>
        )}
      </section>
    </div>
  );
}

const periodFormat = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeZone: "UTC",
});

export function DigestDates({
  periodStart,
  periodEnd,
}: {
  periodStart: string;
  periodEnd: string;
}) {
  return (
    <span className="text-muted-foreground text-xs tabular-nums">
      {periodFormat.formatRange(new Date(periodStart), new Date(periodEnd))}
    </span>
  );
}
