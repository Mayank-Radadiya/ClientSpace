import { expect, it, vi } from "vitest";
import { unzipSync } from "three/examples/jsm/libs/fflate.module.js";
import { invoiceArchive } from "./invoice-download";

it("packages only authorized ready PDFs in one ZIP and identifies skipped rows", async () => {
  const pdf = new Uint8Array([37, 80, 68, 70, 45]);
  const fetchFile = vi.fn(async (url: RequestInfo | URL) =>
    String(url).includes("inv2")
      ? new Response(null, { status: 403 })
      : new Response(pdf, { headers: { "content-type": "application/pdf" } }),
  );
  const result = await invoiceArchive(
    ["ready", "ready", "ready", "pending", "failed", "ready"].map(
      (pdfStatus, index) => ({
        id: "inv" + index,
        number: index,
        pdfStatus,
        status: index === 5 ? "draft" : "sent",
      }),
    ),
    fetchFile,
  );
  expect(fetchFile).toHaveBeenCalledTimes(3);
  expect(result.failed.map((row) => row.id)).toEqual([
    "inv2",
    "inv3",
    "inv4",
    "inv5",
  ]);
  expect(unzipSync(result.zip!)).toEqual({
    "INV-0.pdf": pdf,
    "INV-1.pdf": pdf,
  });
});
