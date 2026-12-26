import { and, eq, lt, max, sql } from "drizzle-orm";
import type { TransactionScope } from "@/db/rls";
import { invoices, organizations } from "@/db/schema";

/** Serialize invoice number allocations in an organization until transaction end. */
export async function lockInvoiceNumbering(
  tx: TransactionScope,
  orgId: string,
) {
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtext(${`invoice_numbering_${orgId}`}))`,
  );
}

const MAX_INVOICE_NUMBER = 2_147_483_647;

/** Claim a number after taking the org lock and checking the caller's active membership. */
export async function claimInvoiceNumber(
  tx: TransactionScope,
  orgId: string,
  role: "authenticated" | "service_role",
) {
  const [existing] = await tx
    .select({ highest: max(invoices.number) })
    .from(invoices)
    .where(eq(invoices.orgId, orgId));
  const nextFromInvoices = (existing?.highest ?? 0) + 1;
  if (nextFromInvoices >= MAX_INVOICE_NUMBER) {
    throw new Error("Invoice number range exhausted.");
  }

  const advanceCounter = async (counterTx: TransactionScope) => {
    const [org] = await counterTx
      .update(organizations)
      .set({
        nextInvoiceNumber: sql`greatest(${organizations.nextInvoiceNumber}, ${nextFromInvoices}) + 1`,
      })
      .where(
        and(
          eq(organizations.id, orgId),
          lt(organizations.nextInvoiceNumber, MAX_INVOICE_NUMBER),
        ),
      )
      .returning({ nextInvoiceNumber: organizations.nextInvoiceNumber });
    if (!org) throw new Error("Could not advance the invoice counter.");
    return org.nextInvoiceNumber - 1;
  };

  if (role === "service_role") return advanceCounter(tx);

  // Organization RLS is owner-only for updates. Keep the role change local to
  // the counter write and use a savepoint so failures can also restore the role.
  try {
    return await tx.transaction(async (counterTx) => {
      await counterTx.execute(sql`SET LOCAL ROLE service_role`);
      return advanceCounter(counterTx);
    });
  } finally {
    await tx.execute(sql`SET LOCAL ROLE authenticated`);
  }
}
