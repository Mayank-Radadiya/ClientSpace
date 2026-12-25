import { redirect } from "next/navigation";
import { createTRPCContext } from "@/lib/trpc/init";
import { InvoicesPageClient } from "@/features/invoices/components/InvoicesPageClient";
import { getInvoiceList } from "@/features/invoices/server/queries";
import { PageLayout } from "../_components/PageLayout";

// The route refresh must see the committed invoice before the data cache catches up.
export const fetchCache = "force-no-store";

export const metadata = { title: "Invoices" };

export default async function InvoicesPage() {
  const ctx = await createTRPCContext();
  if (!ctx || !ctx.orgId) redirect("/onboarding");

  const items = await getInvoiceList(ctx.orgId, ctx.userId).catch(
    () => undefined,
  );

  return (
    <PageLayout bleed>
      <InvoicesPageClient userRole={ctx.role} invoices={items ?? null} />
    </PageLayout>
  );
}
