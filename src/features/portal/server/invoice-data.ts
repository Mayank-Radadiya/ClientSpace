import { and, eq, ne } from "drizzle-orm";
import { withRLS } from "@/db/createDrizzleClient";
import { clients, invoices, organizations } from "@/db/schema";

/** Loads invoice details for the active client in the session's organization. */
export function getPortalInvoice(
  session: { userId: string; orgId: string },
  invoiceId: string,
) {
  return withRLS(session, async (tx) => {
    const client = await tx.query.clients.findFirst({
      where: and(
        eq(clients.userId, session.userId),
        eq(clients.orgId, session.orgId),
        eq(clients.status, "active"),
      ),
      columns: { id: true },
    });
    if (!client) return null;

    const invoice = await tx.query.invoices.findFirst({
      where: and(
        eq(invoices.id, invoiceId),
        eq(invoices.orgId, session.orgId),
        eq(invoices.clientId, client.id),
        ne(invoices.status, "draft"),
      ),
      with: { lineItems: true },
    });
    if (!invoice) return { invoice };

    const organization = await tx.query.organizations.findFirst({
      where: eq(organizations.id, invoice.orgId),
      columns: {
        name: true,
        stripeAccountId: true,
        stripeOnboardingComplete: true,
      },
    });

    return { invoice: { ...invoice, organization: organization ?? null } };
  });
}
