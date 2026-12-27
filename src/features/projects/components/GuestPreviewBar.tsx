"use client";
// src/features/projects/components/GuestPreviewBar.tsx
// Sticky top bar shown when ?preview=guest is active.
// Fix 12: Tailwind semantic classes only.

import { Eye, X } from "lucide-react";

interface GuestPreviewBarProps {
  onExit: () => void;
}

export function GuestPreviewBar({ onExit }: GuestPreviewBarProps) {
  return (
    <div className="border-warning/25 bg-warning-soft text-warning sticky top-0 z-50 flex items-center justify-between border-b px-6 py-2">
      <div className="flex items-center gap-2">
        <Eye size={14} aria-hidden="true" />
        <span className="text-sm font-medium">
          You are previewing as a guest stakeholder.
        </span>
      </div>
      <button
        type="button"
        onClick={onExit}
        className="text-warning hover:bg-warning/15 transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-sm font-medium focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
        aria-label="Exit guest preview"
      >
        Exit preview
        <X size={13} />
      </button>
    </div>
  );
}
