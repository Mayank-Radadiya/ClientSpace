import { Suspense } from "react";
import { redirect } from "next/navigation";
import { createTRPCContext } from "@/lib/trpc/init";
import { InvoicesPageClient } from "@/features/invoices/components/InvoicesPageClient";
import { InvoiceTableSkeleton } from "@/features/invoices/components/InvoiceTableSkeleton";
import { getInvoicePage } from "@/features/invoices/server/invoice-page";
import { PageLayout } from "../_components/PageLayout";

// The route refresh must see the committed invoice before the data cache catches up.
export const fetchCache = "force-no-store";

export const metadata = { title: "Invoices" };

export default async function InvoicesPage() {
  const ctx = await createTRPCContext();
  if (!ctx || !ctx.orgId) redirect("/onboarding");

  return (
    <PageLayout bleed>
      <Suspense fallback={<InvoiceTableSkeleton />}>
        <InvoiceListContent
          orgId={ctx.orgId}
          userId={ctx.userId}
          role={ctx.role}
        />
      </Suspense>
    </PageLayout>
  );
}

async function InvoiceListContent({
  orgId,
  userId,
  role,
}: {
  orgId: string;
  userId: string;
  role: string;
}) {
  const items = await getInvoicePage(orgId, userId).catch(() => undefined);
  return <InvoicesPageClient userRole={role} initialPage={items ?? null} />;
}
