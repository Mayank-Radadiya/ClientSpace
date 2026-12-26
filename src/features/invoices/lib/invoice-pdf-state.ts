export function getInvoicePdfState(
  status: string | undefined,
  pdfStatus: string | null | undefined,
) {
  if (!status || status === "draft") return "hidden";
  switch (pdfStatus) {
    case "ready":
      return "ready";
    case "pending":
    case "generating":
      return "preparing";
    case "failed":
      return "failed";
    default:
      return "unavailable";
  }
}
