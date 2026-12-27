"use client";
import { useSidebar } from "./SidebarContext";

export function SidebarNav({
  title,
  children,
}: {
  title?: string;
  children: React.ReactNode;
}) {
  const { open } = useSidebar();
  return (
    <nav aria-label={title} className="space-y-0.5">
      {title && (
        <div
          aria-hidden
          className="text-muted-foreground flex h-5 items-center overflow-hidden px-4 pb-1 text-xs font-medium"
        >
          {open ? title : <span className="bg-border-strong h-px w-4" />}
        </div>
      )}
      {children}
    </nav>
  );
}
