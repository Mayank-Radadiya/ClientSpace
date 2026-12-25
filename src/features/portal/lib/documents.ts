const fileKinds = new Map([
  ["application/pdf", "PDFs"],
  ["application/msword", "Documents"],
  [
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "Documents",
  ],
  ["application/vnd.ms-excel", "Spreadsheets"],
  [
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Spreadsheets",
  ],
  ["application/vnd.ms-powerpoint", "Presentations"],
  [
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "Presentations",
  ],
  ["application/zip", "Archives"],
  ["application/x-rar-compressed", "Archives"],
  ["image/vnd.adobe.photoshop", "Design files"],
  ["application/postscript", "Design files"],
  ["application/x-figma", "Design files"],
  ["application/x-sketch", "Design files"],
]);

function getFileKind(type: string) {
  const mime = (type.split(";")[0] ?? "").trim().toLowerCase();
  const kind = fileKinds.get(mime);
  if (kind) return kind;
  if (mime.startsWith("image/")) return "Images";
  if (mime.startsWith("audio/")) return "Audio";
  if (mime.startsWith("video/")) return "Video";
  if (mime.startsWith("text/")) return "Text files";
  return "Other files";
}

export function groupDocumentCategories(assets: readonly { type: string }[]) {
  const counts = new Map<string, number>();
  for (const asset of assets) {
    const kind = getFileKind(asset.type);
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }

  return [...counts]
    .sort(([left], [right]) => left.localeCompare(right, "en"))
    .map(([kind, count]) => ({ kind, count }));
}
