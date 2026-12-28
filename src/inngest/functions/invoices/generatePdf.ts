import { randomUUID } from "node:crypto";
import { renderToBuffer } from "@react-pdf/renderer";
import { and, eq, inArray, isNull, lte, ne, or } from "drizzle-orm";
import { z } from "zod";
import { withSystemRLS } from "@/db/createDrizzleClient";
import { invoices, organizations } from "@/db/schema";
import { InvoicePDF } from "@/features/invoices/components/InvoicePDF";
import { calculateTotals } from "@/features/invoices/schemas";
import {
  expireInvoiceCaches,
  removeInvoicePdf,
} from "@/features/invoices/server/effects";
import { inngest } from "@/inngest/client";
import { createAdminClient } from "@/lib/supabase/admin";

const request = z.object({
  orgId: z.uuid(),
  invoiceId: z.uuid(),
  // Older queued messages and recurring issuance request the current pending revision.
  revision: z.number().int().nonnegative().max(2147483647).optional(),
});
type Job = z.infer<typeof request>;
const bucket = "invoices-pdf";

function scope({ orgId, invoiceId, revision }: Job) {
  return and(
    eq(invoices.orgId, orgId),
    eq(invoices.id, invoiceId),
    revision === undefined ? undefined : eq(invoices.pdfRevision, revision),
  );
}

async function claim(job: Job, leaseId: string) {
  return withSystemRLS(async (tx) => {
    const now = new Date();
    const [claimed] = await tx
      .update(invoices)
      .set({
        pdfStatus: "generating",
        pdfLeaseUntil: new Date(now.getTime() + 15 * 60_000),
        pdfLeaseId: leaseId,
        updatedAt: now,
      })
      .where(
        and(
          scope(job),
          ne(invoices.status, "draft"),
          or(
            inArray(invoices.pdfStatus, ["pending", "failed"]),
            and(
              eq(invoices.pdfStatus, "generating"),
              or(
                isNull(invoices.pdfLeaseUntil),
                lte(invoices.pdfLeaseUntil, now),
              ),
            ),
          ),
        ),
      )
      .returning({ id: invoices.id });
    if (!claimed) return null;

    // The update holds the same header lock as the editor until all lines are read.
    const invoice = await tx.query.invoices.findFirst({
      where: scope(job),
      columns: {
        id: true,
        number: true,
        status: true,
        amountCents: true,
        currency: true,
        dueDate: true,
        notes: true,
        taxRateBasisPoints: true,
        createdAt: true,
        pdfRevision: true,
        pdfStorageKey: true,
        pdfUrl: true,
      },
      with: {
        client: {
          columns: { companyName: true, contactName: true, email: true },
        },
        lineItems: {
          columns: { description: true, quantity: true, unitPriceCents: true },
        },
      },
    });
    const org = await tx.query.organizations.findFirst({
      where: eq(organizations.id, job.orgId),
      columns: { name: true, logoUrl: true, accentColor: true },
    });
    if (!invoice || !org) throw new Error("Invoice snapshot unavailable");
    return { invoice, org };
  });
}

const clearLease = { pdfLeaseId: null, pdfLeaseUntil: null };

/** Render and publish only while this specific attempt still owns the revision. */
export async function generatePdf(data: Job) {
  const job = request.parse(data);
  const leaseId = randomUUID();
  const snapshot = await claim(job, leaseId);
  if (!snapshot) return { skipped: true };
  const { invoice, org } = snapshot;
  const { orgId, invoiceId } = job;
  const key = `${orgId}/${invoiceId}/invoice-${invoice.pdfRevision}-${leaseId}.pdf`;
  const ownsLease = and(
    scope({ ...job, revision: invoice.pdfRevision }),
    eq(invoices.pdfLeaseId, leaseId),
    eq(invoices.pdfStatus, "generating"),
  );
  let uploaded = false;
  try {
    const items = invoice.lineItems.map((item) => ({
      ...item,
      quantity: Number(item.quantity),
    }));
    const totals = calculateTotals(items, invoice.taxRateBasisPoints ?? 0);
    const buffer = await renderToBuffer(
      InvoicePDF({
        invoice,
        items,
        totals,
        client: invoice.client ?? {
          companyName: null,
          contactName: null,
          email: "",
        },
        org: { ...org, accentColor: org.accentColor ?? "#3b82f6" },
      }),
    );
    const { error } = await createAdminClient()
      .storage.from(bucket)
      .upload(key, buffer, {
        contentType: "application/pdf",
        cacheControl: "0",
        upsert: false,
      });
    if (error) throw new Error("Invoice PDF upload failed");
    uploaded = true;
    const [published] = await withSystemRLS((tx) =>
      tx
        .update(invoices)
        .set({
          ...clearLease,
          pdfStorageBucket: bucket,
          pdfStorageKey: key,
          pdfUrl: null,
          pdfStatus: "ready",
          pdfGeneratedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(ownsLease)
        .returning({ id: invoices.id }),
    );
    await removeInvoicePdf(
      orgId,
      invoiceId,
      published ? (invoice.pdfStorageKey ?? invoice.pdfUrl) : key,
    );
    return { ok: Boolean(published) };
  } catch (error) {
    // All stages share this failure path on every attempt, including exhaustion.
    // A lost commit acknowledgement must never delete an already published PDF.
    const [failed] = await withSystemRLS((tx) =>
      tx
        .update(invoices)
        .set({ ...clearLease, pdfStatus: "failed", updatedAt: new Date() })
        .where(ownsLease)
        .returning({ id: invoices.id }),
    );
    if (failed && uploaded) await removeInvoicePdf(orgId, invoiceId, key);
    throw error;
  } finally {
    expireInvoiceCaches(orgId, invoiceId);
  }
}

export const generateInvoicePdf = inngest.createFunction(
  {
    id: "invoices-generate-pdf",
    retries: 3,
    concurrency: { limit: 5, key: "event.data.orgId" },
  },
  { event: "invoices/generate.pdf.requested" },
  async ({ event, step }) =>
    step.run("render-and-publish", () =>
      generatePdf(request.parse(event.data)),
    ),
);
