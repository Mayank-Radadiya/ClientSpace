"use client";

import {
  calculateTotals,
  lineTotalCents,
  formatCents,
  type CreateInvoiceInput,
} from "../schemas";

interface Client {
  id: string;
  companyName: string | null;
  contactName: string | null;
  email: string;
}

interface InvoicePreviewProps {
  data: Partial<CreateInvoiceInput>;
  clients: Client[];
}

export function InvoicePreview({ data, clients }: InvoicePreviewProps) {
  const {
    clientId,
    currency = "USD",
    taxRateBasisPoints = 0,
    dueDate,
    notes,
    items = [],
  } = data;

  const client = clients.find((candidate) => candidate.id === clientId);
  const safeItems = items.map((item) => ({
    description: item.description ?? "",
    quantity: Number(item.quantity) || 0,
    unitPriceCents: Number(item.unitPriceCents) || 0,
  }));
  const { subtotal, tax, total } = calculateTotals(
    safeItems,
    taxRateBasisPoints,
  );
  const formattedDate = dueDate
    ? new Date(dueDate).toLocaleDateString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      })
    : "No due date";

  return (
    <section aria-label="Invoice preview" className="p-4 sm:p-5">
      <h2 className="mb-3 text-sm font-semibold">Invoice preview</h2>
      <div className="bg-card min-w-0 space-y-4 rounded-(--radius-panel) border p-4 shadow-(--shadow-panel)">
        <dl className="flex flex-wrap justify-between gap-x-4 gap-y-3 text-sm">
          <div className="min-w-0">
            <dt className="text-muted-foreground mb-1 text-xs">Billed to</dt>
            <dd className="font-medium break-words">
              {client?.companyName ??
                client?.contactName ??
                (client ? client.email : "No client selected")}
            </dd>
            {client && (client.companyName || client.contactName) && (
              <dd className="text-muted-foreground text-xs break-words">
                {client.email}
              </dd>
            )}
          </div>
          <div>
            <dt className="text-muted-foreground mb-1 text-xs">Due date</dt>
            <dd className="font-medium tabular-nums">{formattedDate}</dd>
          </div>
        </dl>

        <div className="overflow-x-auto">
          <table className="w-full text-sm tabular-nums">
            <thead className="bg-muted/40 text-muted-foreground border-y text-xs">
              <tr>
                <th scope="col" className="py-2 pl-2 text-left font-medium">
                  Item
                </th>
                <th scope="col" className="px-2 text-right font-medium">
                  Qty
                </th>
                <th scope="col" className="px-2 text-right font-medium">
                  Rate
                </th>
                <th scope="col" className="pr-2 text-right font-medium">
                  Amount
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {safeItems.map((item, index) => (
                <tr key={index}>
                  <td className="min-w-16 py-2 pl-2 break-words">
                    {item.description || "—"}
                  </td>
                  <td className="px-2 text-right">{item.quantity}</td>
                  <td className="px-2 text-right whitespace-nowrap">
                    {formatCents(item.unitPriceCents, currency)}
                  </td>
                  <td className="pr-2 text-right font-medium whitespace-nowrap">
                    {formatCents(
                      lineTotalCents(item.quantity, item.unitPriceCents),
                      currency,
                    )}
                  </td>
                </tr>
              ))}
              {!safeItems.length && (
                <tr>
                  <td
                    colSpan={4}
                    className="text-muted-foreground py-3 text-center"
                  >
                    No items added yet
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <dl className="ml-auto grid max-w-64 grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2 text-sm tabular-nums">
          <dt className="text-muted-foreground">Subtotal</dt>
          <dd className="text-right">{formatCents(subtotal, currency)}</dd>
          <dt className="text-muted-foreground">
            Tax ({taxRateBasisPoints / 100}%)
          </dt>
          <dd className="text-right">{formatCents(tax, currency)}</dd>
          <div className="col-span-2 flex flex-wrap items-baseline justify-between gap-2 border-t pt-2 font-semibold">
            <dt>Total</dt>
            <dd className="text-lg">{formatCents(total, currency)}</dd>
          </div>
        </dl>

        {notes && (
          <div className="border-t pt-3">
            <p className="text-muted-foreground mb-1 text-xs font-medium">
              Notes
            </p>
            <p className="text-sm break-words whitespace-pre-wrap">{notes}</p>
          </div>
        )}
      </div>
    </section>
  );
}
