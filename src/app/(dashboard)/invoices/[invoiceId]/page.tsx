// src/app/(dashboard)/invoices/[invoiceId]/page.tsx
// Invoice detail page — renders full invoice info with line items and status actions.

import { redirect } from "next/navigation";
import { createTRPCContext } from "@/lib/trpc/init";
import { getServerCaller } from "@/lib/trpc/server";
import { InvoiceDetailPageClient } from "@/features/invoices/components/InvoiceDetailPageClient";

// PDF generation updates the invoice asynchronously.
export const fetchCache = "force-no-store";

export const metadata = { title: "Invoice Details" };

export default async function InvoiceDetailPage({
  params,
}: {
  params: Promise<{ invoiceId: string }>;
}) {
  const { invoiceId } = await params;
  const ctx = await createTRPCContext();
  if (!ctx || !ctx.orgId) redirect("/onboarding");

  const caller = await getServerCaller();
  const invoice = await caller?.invoices
    .byId({ id: invoiceId })
    .catch(() => null);

  return (
    <InvoiceDetailPageClient
      canManage={ctx.role === "owner" || ctx.role === "admin"}
      invoiceId={invoiceId}
      invoice={invoice ?? null}
    />
  );
}
