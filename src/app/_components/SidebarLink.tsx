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
        "relative flex h-8 items-center gap-2.5 rounded-md px-2.5 text-sm transition-colors pointer-coarse:h-11",
        !open && "justify-center",
        isActive
          ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium"
          : "text-muted-foreground hover:bg-muted hover:text-foreground",
        className,
      )}
    >
      {isActive && (
        <span
          aria-hidden
          className="bg-sidebar-ring absolute left-0 h-4 w-0.5 rounded-full"
        />
      )}
      {icon}
      {open && <span className="truncate">{label}</span>}
    </Link>
  );
});
