import { format } from "date-fns";
import { Download } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { formatCents, type Currency } from "@/features/invoices/schemas";
import { cn } from "@/lib/utils";

interface ClientInvoiceListProps {
  invoices: Array<{
    id: string;
    number: number;
    status: string;
    dueDate: string | null;
    amountCents: number;
    currency: Currency;
    pdfSignedUrl?: string | null;
  }>;
  emptyMessage?: string;
}

function statusVariant(status: string) {
  switch (status) {
    case "paid":
      return "success" as const;
    case "overdue":
      return "error" as const;
    case "sent":
      return "warning" as const;
    default:
      return "secondary" as const;
  }
}

export function ClientInvoiceList({
  invoices,
  emptyMessage = "No invoices to show right now.",
}: ClientInvoiceListProps) {
  if (invoices.length === 0) {
    return (
      <div className="text-muted-foreground bg-card rounded-xl border p-6 text-sm">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border">
      <table className="w-full text-sm">
        <thead className="bg-muted/40">
          <tr>
            <th className="px-4 py-3 text-left font-medium">Invoice</th>
            <th className="px-4 py-3 text-left font-medium">Status</th>
            <th className="px-4 py-3 text-left font-medium">Due</th>
            <th className="px-4 py-3 text-left font-medium">Amount</th>
            <th className="px-4 py-3 text-right font-medium">PDF</th>
          </tr>
        </thead>
        <tbody>
          {invoices.map((inv) => (
            <tr
              key={inv.id}
              className={cn(
                "bg-card border-t",
                inv.status === "overdue" && "bg-destructive/5",
              )}
            >
              <td className="px-4 py-3 font-medium whitespace-nowrap tabular-nums">
                <Link
                  href={`/portal/invoices/${inv.id}`}
                  className="text-link font-mono underline underline-offset-4"
                >
                  INV-{inv.number}
                </Link>
              </td>
              <td className="px-4 py-3">
                <Badge
                  dot
                  variant={statusVariant(inv.status)}
                  className="capitalize"
                >
                  {inv.status}
                </Badge>
              </td>
              <td className="text-muted-foreground px-4 py-3 whitespace-nowrap tabular-nums">
                {inv.dueDate
                  ? format(new Date(inv.dueDate), "MMM d, yyyy")
                  : "-"}
              </td>
              <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                {formatCents(inv.amountCents, inv.currency)}
              </td>
              <td className="px-4 py-3 text-right">
                {inv.pdfSignedUrl ? (
                  <a
                    href={`/api/invoices/${inv.id}/pdf`}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Download PDF for invoice ${inv.number}`}
                    className="hover:bg-accent inline-flex h-8 w-8 items-center justify-center rounded-md"
                  >
                    <Download className="h-4 w-4" />
                  </a>
                ) : (
                  <span className="text-muted-foreground text-xs">
                    Unavailable
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
