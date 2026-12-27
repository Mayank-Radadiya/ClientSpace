"use client";

// src/features/projects/project-detail/components/v3/GuestPreviewBar.tsx
// 48px sticky amber bar at Zone 0.

import { Eye } from "lucide-react";

interface GuestPreviewBarProps {
  onExitPreview: () => void;
}

export function GuestPreviewBar({ onExitPreview }: GuestPreviewBarProps) {
  return (
    <div className="bg-warning-soft border-warning/25 text-warning flex h-12 w-full items-center justify-center gap-3 border-b px-6">
      <Eye size={14} className="shrink-0" aria-hidden="true" />
      <span className="text-sm font-medium">
        You&apos;re previewing this project as your client would see it
      </span>
      <button
        type="button"
        onClick={onExitPreview}
        className="border-warning/30 bg-warning/10 hover:bg-warning/20 text-warning transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background flex cursor-pointer items-center gap-1.5 rounded-md border px-3 py-1 text-xs font-medium focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
      >
        Exit preview
      </button>
    </div>
  );
}
