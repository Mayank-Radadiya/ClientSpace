"use client";
import { useSidebar } from "./SidebarContext";
import { cn } from "@/lib/utils";

export function DesktopSidebar({
  children,
  className,
  ...props
}: React.ComponentProps<"aside">) {
  const { open } = useSidebar();
  return (
    <aside
      {...props}
      id="workspace-navigation"
      className={cn(
        "bg-sidebar text-sidebar-foreground fixed inset-y-0 left-0 z-40 hidden flex-col border-r md:flex",
        open ? "w-60" : "w-16",
        className,
      )}
    >
      {children}
    </aside>
  );
}
