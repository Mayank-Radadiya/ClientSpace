import { revalidateTag } from "next/cache";
import { inngest } from "@/inngest/client";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolvePrivateDocument } from "@/lib/storage/private-documents";
import type { invoices } from "@/db/schema";

type Invoice = typeof invoices.$inferSelect;

/** Expire shared billing and activity tags after commit, including worker writes. */
export function expireInvoiceCaches(orgId: string, ...ids: string[]) {
  // Project financials share the organization's invoices tag. Workers may run
  // outside a Next request, so volatile invoice reads also bypass the data cache.
  try {
    for (const suffix of [
      "invoices",
      "activity",
      "projects",
      ...ids.map((id) => "invoice-" + id),
    ])
      revalidateTag("org-" + orgId + "-" + suffix, { expire: 0 });
  } catch {
    console.warn("[invoices] Cache invalidation unavailable outside request");
  }
}

/** Reset all document references atomically with an edit or issuance. */
export function nextDocument(revision: number) {
  return {
    pdfRevision: revision + 1,
    pdfStatus: "pending",
    pdfGeneratedAt: null,
    pdfLeaseId: null,
    pdfLeaseUntil: null,
    pdfUrl: null,
    pdfStorageBucket: null,
    pdfStorageKey: null,
  };
}

/** Only delete an immutable, no-longer-current object in this invoice's namespace. */
export async function removeInvoicePdf(
  orgId: string,
  id: string,
  key: string | null,
) {
  if (!key) return;
  try {
    const object = resolvePrivateDocument("invoices-pdf", key, orgId, id);
    if (!object) return;
    const { error } = await createAdminClient()
      .storage.from(object.bucket)
      .remove([object.key]);
    if (error) throw error;
  } catch {
    console.warn("[invoices] Superseded PDF cleanup failed");
  }
}

/** A committed pending revision is the durable job, even if the relay is down. */
export async function dispatchPdf(
  row: Pick<Invoice, "orgId" | "id" | "pdfRevision">,
) {
  const { orgId, id: invoiceId, pdfRevision: revision } = row;
  try {
    await inngest.send({
      name: "invoices/generate.pdf.requested",
      data: { orgId, invoiceId, revision },
    });
  } catch {
    console.warn("[invoices] Pending PDF will be dispatched by reconciliation");
  }
}
