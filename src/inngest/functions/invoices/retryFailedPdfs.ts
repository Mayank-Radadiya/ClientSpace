import { and, asc, eq, gt, isNull, lte, ne, or } from "drizzle-orm";
import { withSystemRLS } from "@/db/createDrizzleClient";
import { invoices } from "@/db/schema";
import { inngest } from "@/inngest/client";

const pageSize = 100;

/** Find a bounded page of recoverable jobs, including pre-lease generating rows. */
export async function findPdfRetries(after?: string, now = new Date()) {
  return withSystemRLS((tx) =>
    tx
      .select({
        invoiceId: invoices.id,
        orgId: invoices.orgId,
        revision: invoices.pdfRevision,
      })
      .from(invoices)
      .where(
        and(
          ne(invoices.status, "draft"),
          after ? gt(invoices.id, after) : undefined,
          or(
            eq(invoices.pdfStatus, "failed"),
            and(
              eq(invoices.pdfStatus, "generating"),
              or(
                isNull(invoices.pdfLeaseUntil),
                lte(invoices.pdfLeaseUntil, now),
              ),
            ),
            and(
              eq(invoices.pdfStatus, "pending"),
              lte(invoices.updatedAt, new Date(now.getTime() - 5 * 60_000)),
            ),
          ),
        ),
      )
      .orderBy(asc(invoices.id))
      .limit(pageSize),
  );
}

export const retryFailedPdfs = inngest.createFunction(
  { id: "invoices-retry-failed-pdfs", retries: 2 },
  { cron: "*/15 * * * *" },
  async ({ step, event }) => {
    let cursor: string | undefined;
    let retried = 0;
    const now = new Date(event.ts ?? Date.now());
    do {
      const after = cursor;
      const batch = await step.run("recover-" + (after ?? "first"), () =>
        findPdfRetries(after, now),
      );
      if (!batch.length) break;
      await step.sendEvent(
        "relay-" + (after ?? "first"),
        batch.map((data) => ({
          name: "invoices/generate.pdf.requested",
          data,
        })),
      );
      retried += batch.length;
      cursor = batch.length === pageSize ? batch.at(-1)?.invoiceId : undefined;
    } while (cursor);
    return { retried };
  },
);
