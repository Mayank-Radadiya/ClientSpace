import Link from "next/link";
import { Badge } from "@/components/ui/badge";

const statusStyle = {
  draft: { label: "Draft", variant: "secondary" },
  sent: { label: "Sent", variant: "warning" },
  viewed: { label: "Viewed", variant: "secondary" },
  paid: { label: "Paid", variant: "success" },
  overdue: { label: "Overdue", variant: "error" },
  cancelled: { label: "Cancelled", variant: "secondary" },
} as const;

export type InvoiceUiStatus = keyof typeof statusStyle;

export function normalizeStatus(status: string): InvoiceUiStatus {
  return Object.hasOwn(statusStyle, status)
    ? (status as InvoiceUiStatus)
    : "draft";
}

export function InvoiceListStatus({ status }: { status: InvoiceUiStatus }) {
  const { label, variant } = statusStyle[status];
  return (
    <Badge dot variant={variant} aria-label={`Invoice status ${label}`}>
      {label}
    </Badge>
  );
}

const dateFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

export function formatListDate(date?: string | null) {
  return date ? dateFormat.format(new Date(date)) : "—";
}

export function formatListAmount(cents: number, currency: string) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    currencyDisplay: "code",
  }).format(cents / 100);
}

export interface InvoiceListDisplayData {
  id: string;
  number: number;
  status: string;
  amountCents: number;
  currency: string;
  issuedDate?: string | null;
  dueDate: string | null;
  clientCompanyName: string | null;
  clientContactName: string | null;
  clientEmail: string | null;
  projectId?: string | null;
  projectName?: string;
}

export function invoiceClientName(invoice: InvoiceListDisplayData) {
  const name =
    invoice.clientCompanyName ??
    invoice.clientContactName ??
    invoice.clientEmail ??
    "Unknown";
  return name.replace(/,+/g, " ").replace(/\s+/g, " ").trim();
}

export function InvoiceProjectLink({
  id,
  name,
}: {
  id?: string | null;
  name?: string;
}) {
  if (!id) return null;

  return (
    <Link
      href={`/projects/${id}`}
      className="text-muted-foreground hover:text-foreground inline-block max-w-full text-xs wrap-anywhere hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:items-center"
      onClick={(event) => event.stopPropagation()}
    >
      {name ?? "View project"}
    </Link>
  );
}
