import { eq, max, sql } from "drizzle-orm";
import type { TransactionScope } from "@/db/rls";
import { invoices, organizations } from "@/db/schema";

/** Allocate a number while holding the same organization lock for every invoice writer. */
export async function claimInvoiceNumber(tx: TransactionScope, orgId: string) {
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtext(${`invoice_numbering_${orgId}`}))`,
  );

  const org = await tx.query.organizations.findFirst({
    where: eq(organizations.id, orgId),
    columns: { nextInvoiceNumber: true },
  });
  if (!org) throw new Error("Organization not found.");

  // Authenticated admins cannot update the organization counter. Include all
  // invoice statuses so both creation paths account for earlier copies.
  const [existing] = await tx
    .select({ highest: max(invoices.number) })
    .from(invoices)
    .where(eq(invoices.orgId, orgId));
  const number = Math.max(org.nextInvoiceNumber, (existing?.highest ?? 0) + 1);
  if (number >= 2_147_483_647) {
    throw new Error("Invoice number range exhausted.");
  }

  return number;
}
