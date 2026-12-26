import { redirect } from "next/navigation";
import { RecurringInvoicesPage } from "@/features/recurring-invoices/components/RecurringInvoicesPage";
import { recurringInvoiceScope } from "@/features/recurring-invoices/server/access";
import { getActiveOrgId } from "@/lib/auth/orgSwitcher";
import { createTRPCContext } from "@/lib/trpc/init";
import { PageLayout } from "../../_components/PageLayout";

export const metadata = { title: "Recurring invoices" };

export default async function Page() {
  const ctx = await createTRPCContext();
  if (!ctx) redirect("/login");
  const activeOrgId = await getActiveOrgId();
  if (
    (activeOrgId && activeOrgId !== ctx.orgId) ||
    (ctx.role !== "owner" && ctx.role !== "admin")
  ) {
    redirect("/invoices");
  }

  const scope = recurringInvoiceScope(ctx);
  return (
    <PageLayout>
      <RecurringInvoicesPage key={scope} scope={scope} />
    </PageLayout>
  );
}
