"use client";

import { useRouter } from "next/navigation";
import { InvoiceBuilder } from "@/features/invoices/components/InvoiceBuilder";
import {
  CURRENCIES,
  type CreateInvoiceInput,
} from "@/features/invoices/schemas";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

interface Client {
  id: string;
  companyName: string | null;
  contactName: string | null;
  email: string;
}

interface Project {
  id: string;
  clientId: string;
  name: string;
}

interface LineItem {
  id: string;
  description: string;
  quantity: string;
  unitPriceCents: number;
}

interface InvoiceDetail {
  id: string;
  number: number;
  clientId: string;
  projectId: string | null;
  dueDate: string | null;
  currency: string;
  taxRateBasisPoints: number;
  notes: string | null;
  lineItems: LineItem[];
}

export function InvoiceEditClient({
  clients,
  projects,
  invoice,
}: {
  clients: Client[];
  projects: Project[];
  invoice: InvoiceDetail;
}) {
  const router = useRouter();

  const currency = CURRENCIES.find((value) => value === invoice.currency);
  if (!currency) {
    return (
      <div className="space-y-3 p-6">
        <p>This invoice uses an unsupported currency.</p>
        <Button asChild variant="outline">
          <Link href="/invoices">Back to invoices</Link>
        </Button>
      </div>
    );
  }

  const initialData: CreateInvoiceInput = {
    clientId: invoice.clientId,
    projectId: invoice.projectId || "",
    currency,
    taxRateBasisPoints: invoice.taxRateBasisPoints,
    dueDate: invoice.dueDate || undefined,
    notes: invoice.notes || "",
    items: invoice.lineItems.map((item) => ({
      description: item.description,
      quantity: Number(item.quantity),
      unitPriceCents: item.unitPriceCents,
    })),
  };

  return (
    <div className="mx-auto w-full max-w-7xl min-w-0 space-y-4">
      <header className="space-y-2">
        <Link
          href="/invoices"
          className="text-link inline-flex items-center gap-1.5 rounded-sm text-sm underline-offset-4 hover:underline pointer-coarse:min-h-11"
        >
          <ArrowLeft size={16} aria-hidden="true" />
          Invoices
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">
          Edit invoice{" "}
          <span className="font-mono text-base">INV-{invoice.number}</span>
        </h1>
      </header>
      <div className="border-border bg-card flex min-w-0 flex-col overflow-hidden rounded-(--radius-panel) border shadow-(--shadow-panel) lg:flex-row">
        <InvoiceBuilder
          clients={clients}
          projects={projects}
          invoiceId={invoice.id}
          initialData={initialData}
          previewOpen
          stackPreview
          onSuccess={() => router.push("/invoices")}
          onCancel={() => router.push("/invoices")}
        />
      </div>
    </div>
  );
}
