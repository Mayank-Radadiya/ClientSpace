"use client";

import { memo, useCallback } from "react";
import { usePathname } from "next/navigation";

import Link from "next/link";
import { cn } from "@/lib/utils";
import { useSidebar } from "@/components/global/sidebar/components/SidebarContext";
import { trpc } from "@/trpc/client";

interface SidebarLinkProps {
  href: string;
  label: string;
  icon: React.ReactNode;
  className?: string;
}

export const SidebarLink = memo(function SidebarLink({
  href,
  label,
  icon,
  className,
}: SidebarLinkProps) {
  const pathname = usePathname();
  const { open } = useSidebar();
  const utils = trpc.useUtils();
  const isActive =
    pathname === href || (href !== "/" && pathname.startsWith(href + "/"));

  const handleMouseEnter = useCallback(() => {
    if (isActive) return; // Already on this page, data is loaded

    switch (href) {
      case "/dashboard":
        void utils.dashboard.getMetrics.prefetch();
        void utils.dashboard.getRecentProjects.prefetch();
        break;
      case "/projects":
        void utils.project.getBootstrap.prefetch({
          search: "",
          status: [],
          priority: [],
          limit: 50,
        });
        break;
      case "/clients":
        void utils.clients.getBootstrap.prefetch();
        break;
      case "/invoices":
        void utils.invoice.getAll.prefetch({ status: undefined });
        break;
      // /settings — no heavy query to prefetch
    }
  }, [href, isActive, utils]);

  return (
    <Link
      href={href}
      aria-label={label}
      aria-current={isActive ? "page" : undefined}
      title={open ? undefined : label}
      onMouseEnter={handleMouseEnter}
      className={cn(
        "transition-control focus-visible:ring-ring focus-visible:ring-offset-sidebar relative flex h-8 items-center gap-2.5 rounded-md ps-4 pe-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-offset-1 motion-safe:active:scale-[0.99] pointer-coarse:h-11 [&>svg]:shrink-0",
        isActive
          ? "bg-accent-blue-soft text-sidebar-accent-foreground [&>svg]:text-accent-blue font-medium"
          : "text-muted-foreground hover:bg-muted hover:text-foreground",
        className,
      )}
    >
      <span
        aria-hidden
        className={cn(
          "bg-accent-blue transition-control absolute left-0 h-4 w-0.5 rounded-full",
          !isActive && "scale-y-50 opacity-0",
        )}
      />
      {icon}
      <span
        aria-hidden
        className={cn("transition-control truncate", !open && "opacity-0")}
      >
        {label}
      </span>
    </Link>
  );
});
