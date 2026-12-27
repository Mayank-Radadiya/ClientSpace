import {
  Archive,
  FileImage,
  FileText,
  FileType,
  FileVideo,
  FileAudio,
  FileSpreadsheet,
  Presentation,
  File as GenericFile,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { FileKind, ProjectFile } from "@/features/files/types";

// --- Configuration Maps ---

const FILE_KIND_LABELS: Record<string, string> = {
  pdf: "PDF",
  image: "Image",
  doc: "Doc",
  archive: "Archive",
  video: "Video",
  audio: "Audio",
  zip: "Zip",
  rar: "Rar",
  ppt: "Ppt",
  pptx: "Pptx",
  xls: "Xls",
  xlsx: "Xlsx",
  csv: "Csv",
};

const FILE_ICON_CONFIG: Record<string, { Icon: LucideIcon; color: string }> = {
  pdf: { Icon: FileType, color: "text-muted-foreground" },
  image: { Icon: FileImage, color: "text-muted-foreground" },
  doc: { Icon: FileText, color: "text-muted-foreground" },
  archive: { Icon: Archive, color: "text-muted-foreground" },
  video: { Icon: FileVideo, color: "text-muted-foreground" },
  audio: { Icon: FileAudio, color: "text-muted-foreground" },
  zip: { Icon: Archive, color: "text-muted-foreground" },
  rar: { Icon: Archive, color: "text-muted-foreground" },
  ppt: { Icon: Presentation, color: "text-muted-foreground" },
  pptx: { Icon: Presentation, color: "text-muted-foreground" },
  xls: { Icon: FileSpreadsheet, color: "text-muted-foreground" },
  xlsx: { Icon: FileSpreadsheet, color: "text-muted-foreground" },
  csv: { Icon: FileSpreadsheet, color: "text-muted-foreground" },
};

const APPROVAL_CONFIG = {
  approved: {
    label: "Approved",
    color: "bg-(--success-soft) text-success",
  },
  changes_requested: {
    label: "Changes requested",
    color: "bg-(--danger-soft) text-destructive",
  },
  pending_review: {
    label: "Pending review",
    color: "bg-(--warning-soft) text-warning",
  },
} as const;

// --- Utility Functions ---

export function inferFileKind(mimeType: string): FileKind {
  const mime = mimeType.toLowerCase();

  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";

  if (mime.includes("pdf")) return "pdf";
  if (mime.includes("csv")) return "csv";
  if (mime.includes("zip")) return "zip";
  if (mime.includes("rar")) return "rar";

  if (/presentation|powerpoint|ppt/.test(mime))
    return mime.includes("pptx") ? "pptx" : "ppt";
  if (/spreadsheet|excel|xls/.test(mime))
    return mime.includes("xlsx") ? "xlsx" : "xls";
  if (/word|document|doc/.test(mime)) return "doc";
  if (/tar|archive/.test(mime)) return "archive";

  return "other";
}

export function formatFileSize(bytes: number | null): string {
  if (!bytes || bytes <= 0) return "-";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const exponent = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );
  const value = bytes / 1024 ** exponent;

  return `${value.toFixed(exponent === 0 ? 0 : 1)} ${units[exponent]}`;
}

export function fileKindLabel(kind: FileKind): string {
  return FILE_KIND_LABELS[kind] || "File";
}

// --- Components ---

export function FileTypeIcon({ kind }: { kind: FileKind }) {
  const config = FILE_ICON_CONFIG[kind];

  if (!config) {
    return <GenericFile className="text-muted-foreground h-4 w-4" />;
  }

  const { Icon, color } = config;
  return <Icon className={cn("h-4 w-4", color)} />;
}

export function FileTypeBadge({ kind }: { kind: FileKind }) {
  return (
    <Badge
      variant="outline"
      className={cn(
        "h-6 rounded-md px-2 text-[11px] font-medium",
        "bg-muted text-muted-foreground border-border",
      )}
    >
      {fileKindLabel(kind)}
    </Badge>
  );
}

export function ApprovalBadge({
  status,
}: {
  status: ProjectFile["approvalStatus"];
}) {
  const config = APPROVAL_CONFIG[status] || APPROVAL_CONFIG.pending_review;

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-1 text-xs leading-none font-medium whitespace-nowrap",
        config.color,
      )}
    >
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {config.label}
    </span>
  );
}
