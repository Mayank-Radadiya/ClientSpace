export function getPortalPdfState(
  status: string | undefined,
  url: string | null | undefined,
) {
  if (status === "pending" || status === "generating") return "preparing";
  if (status === "failed") return "failed";
  if (status === "ready" && url) return "download";
  return "unavailable";
}
