import { getInvoicePdfState } from "./invoice-pdf-state";

type DownloadRow = {
  id: string;
  number: number;
  status: string;
  pdfStatus: string | null;
};

/** Fetch each private document through its existing authorization gate before packaging. */
export async function invoiceArchive(
  rows: DownloadRow[],
  fetchFile: typeof fetch = fetch,
) {
  const files: Record<string, Uint8Array> = {};
  const failed: { id: string; number: number; reason: string }[] = [];
  for (const { id, number, status, pdfStatus } of rows) {
    const state = getInvoicePdfState(status, pdfStatus);
    if (state !== "ready") {
      failed.push({
        id,
        number,
        reason:
          state === "hidden"
            ? "Draft"
            : state === "failed"
              ? "PDF failed. Retry PDF."
              : "PDF not ready",
      });
      continue;
    }
    try {
      const response = await fetchFile("/api/invoices/" + id + "/pdf", {
        cache: "no-store",
      });
      if (
        response.status !== 200 ||
        !response.headers.get("content-type")?.startsWith("application/pdf")
      ) {
        failed.push({
          id,
          number,
          reason: response.status === 403 ? "Access denied" : "PDF unavailable",
        });
        continue;
      }
      files["INV-" + number + ".pdf"] = new Uint8Array(
        await response.arrayBuffer(),
      );
    } catch {
      failed.push({ id, number, reason: "PDF request failed" });
    }
  }
  const count = Object.keys(files).length;
  if (!count) return { failed, zip: null, count };
  // Load the existing Three.js distribution's ZIP utility only on demand.
  const { zipSync } = await import("three/examples/jsm/libs/fflate.module.js");
  return { failed, zip: zipSync(files, { level: 0 }), count };
}
