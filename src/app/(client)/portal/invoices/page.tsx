import { redirect } from "next/navigation";
import { getServerCaller } from "@/trpc/server";
import { ClientInvoiceList } from "@/features/portal/components/ClientInvoiceList";

export const metadata = { title: "Invoices" };

export default async function PortalInvoicesPage() {
  const caller = await getServerCaller();
  if (!caller) redirect("/login");

  const invoices = await caller.portal.allInvoices();

  return (
    <div className="min-w-0 space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Invoices</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Review invoice balances and download available PDFs.
        </p>
      </div>

      <ClientInvoiceList
        invoices={invoices}
        emptyMessage="No invoices available yet."
      />
    </div>
  );
}
