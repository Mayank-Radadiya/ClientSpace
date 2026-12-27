import {
  FileText,
  FileImage,
  FileVideo,
  FileAudio,
  FileArchive,
  FileSpreadsheet,
  Presentation,
  File,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { FileKind } from "../types";

type FileTypeIconProps = {
  kind: FileKind;
  className?: string;
};

export function FileTypeIcon({
  kind,
  className = "h-5 w-5",
}: FileTypeIconProps) {
  const iconProps = {
    className: cn("text-muted-foreground", className),
    strokeWidth: 1.5,
    "aria-hidden": true,
  } as const;

  switch (kind) {
    case "pdf":
    case "doc":
      return <FileText {...iconProps} />;
    case "image":
      return <FileImage {...iconProps} />;
    case "video":
      return <FileVideo {...iconProps} />;
    case "audio":
      return <FileAudio {...iconProps} />;
    case "xls":
    case "xlsx":
    case "csv":
      return <FileSpreadsheet {...iconProps} />;
    case "ppt":
    case "pptx":
      return <Presentation {...iconProps} />;
    case "zip":
    case "rar":
    case "archive":
      return <FileArchive {...iconProps} />;
    default:
      return <File {...iconProps} />;
  }
}
