import {
  FileType,
  FileText,
  FileImage,
  FileVideo,
  FileAudio,
  FileSpreadsheet,
  Presentation,
  FileArchive,
  type LucideIcon,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { FileKind } from "../types";

type FileTypeBadgeProps = {
  kind: FileKind;
};

const badgeConfig: Record<
  FileKind,
  {
    label: string;
    icon: LucideIcon;
  }
> = {
  pdf: {
    label: "PDF",
    icon: FileType,
  },
  doc: {
    label: "DOC",
    icon: FileText,
  },
  image: {
    label: "IMG",
    icon: FileImage,
  },
  video: {
    label: "VID",
    icon: FileVideo,
  },
  audio: {
    label: "AUD",
    icon: FileAudio,
  },
  xls: {
    label: "XLS",
    icon: FileSpreadsheet,
  },
  xlsx: {
    label: "XLS",
    icon: FileSpreadsheet,
  },
  csv: {
    label: "CSV",
    icon: FileSpreadsheet,
  },
  ppt: {
    label: "PPT",
    icon: Presentation,
  },
  pptx: {
    label: "PPT",
    icon: Presentation,
  },
  zip: {
    label: "ZIP",
    icon: FileArchive,
  },
  rar: {
    label: "RAR",
    icon: FileArchive,
  },
  archive: {
    label: "ARC",
    icon: FileArchive,
  },
  other: {
    label: "FILE",
    icon: FileType,
  },
};

export function FileTypeBadge({ kind }: FileTypeBadgeProps) {
  const config = badgeConfig[kind] ?? badgeConfig.other;
  const Icon = config.icon;

  return (
    <Badge
      variant="outline"
      className="bg-muted text-muted-foreground inline-flex h-6 items-center gap-1 rounded-md border px-2 text-xs font-medium whitespace-nowrap"
    >
      <Icon className="h-3 w-3" />
      {config.label}
    </Badge>
  );
}
