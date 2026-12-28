export function getFilePreviewType(mimeType: string) {
  const type = mimeType.toLowerCase().split(";", 1)[0]?.trim() ?? "";
  if (type === "application/pdf") return "pdf";
  if (
    [
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/gif",
      "image/avif",
      "image/bmp",
      "image/svg+xml",
      "image/x-icon",
      "image/vnd.microsoft.icon",
    ].includes(type)
  )
    return "image";
  return null;
}
