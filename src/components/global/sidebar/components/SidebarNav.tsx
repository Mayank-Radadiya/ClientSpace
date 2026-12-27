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
      {title && open && (
        <div className="text-muted-foreground px-2.5 pb-1 text-xs font-medium">
          {title}
        </div>
      )}
      {children}
    </nav>
  );
}
