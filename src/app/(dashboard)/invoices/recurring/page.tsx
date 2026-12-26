import { redirect } from "next/navigation";
import { RecurringInvoicesPage } from "@/features/recurring-invoices/components/RecurringInvoicesPage";
import {
  canManageRecurringInvoices,
  recurringInvoiceScope,
} from "@/features/recurring-invoices/server/access";
import { createTRPCContext } from "@/lib/trpc/init";
import { PageLayout } from "../../_components/PageLayout";

export const metadata = { title: "Recurring invoices" };

export default async function Page() {
  const ctx = await createTRPCContext();
  if (!ctx) redirect("/login");
  if (!(await canManageRecurringInvoices(ctx))) redirect("/invoices");

  const scope = recurringInvoiceScope(ctx);
  return (
    <PageLayout>
      <RecurringInvoicesPage key={scope} scope={scope} />
    </PageLayout>
  );
}
