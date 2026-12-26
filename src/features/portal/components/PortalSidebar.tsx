"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  ListChecks,
  FolderKanban,
  FileText,
  MessageSquare,
  FileIcon,
  Settings,
  Menu,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useState } from "react";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

const navItems: NavItem[] = [
  { label: "Dashboard", href: "/portal", icon: LayoutDashboard },
  { label: "Onboarding", href: "/portal/onboarding", icon: ListChecks },
  { label: "Projects", href: "/portal/projects", icon: FolderKanban },
  { label: "Invoices", href: "/portal/invoices", icon: FileText },
  { label: "Messages", href: "/portal/messages", icon: MessageSquare },
  { label: "Status digests", href: "/portal/digests", icon: FileText },
  { label: "Documents", href: "/portal/documents", icon: FileIcon },
  { label: "Settings", href: "/portal/settings", icon: Settings },
];

export function PortalSidebar() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  const nav = (
    <nav className="flex flex-1 flex-col gap-1 px-3 py-4">
      {navItems.map((item) => {
        const isActive =
          item.href === "/portal"
            ? pathname === "/portal"
            : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={isActive ? "page" : undefined}
            onClick={() => setOpen(false)}
            className={cn(
              "focus-visible:outline-ring flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-2",
              isActive && item.href === "/portal/onboarding"
                ? "portal-accent-border bg-muted text-foreground border-l-2"
                : isActive
                  ? "portal-nav-active"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
          >
            <item.icon className="h-4 w-4 shrink-0" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <>
      {/* Mobile trigger */}
      <button
        type="button"
        className="bg-background border-border focus-visible:outline-ring fixed top-4 left-4 z-50 flex size-9 items-center justify-center rounded-md border focus-visible:outline-2 focus-visible:outline-offset-2 md:hidden"
        onClick={() => setOpen(!open)}
        aria-controls="portal-mobile-nav"
        aria-expanded={open}
        aria-label={open ? "Close menu" : "Open menu"}
      >
        {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
      </button>

      {/* Mobile overlay */}
      {open && (
        <div
          className="fixed inset-0 z-40 bg-black/30 md:hidden"
          onClick={() => setOpen(false)}
        />
      )}

      {/* Mobile sidebar */}
      <aside
        id="portal-mobile-nav"
        className={cn(
          "bg-background fixed inset-y-0 left-0 z-[45] flex w-64 flex-col border-r motion-safe:transition-transform motion-safe:duration-[260ms] motion-safe:ease-[cubic-bezier(0.2,0.8,0.2,1)] md:hidden",
          open ? "translate-x-0" : "invisible -translate-x-full",
        )}
      >
        <div className="flex h-16 items-center border-b pr-4 pl-16 font-semibold">
          Portal
        </div>
        {nav}
      </aside>

      {/* Desktop sidebar */}
      <aside className="hidden md:flex md:w-56 md:flex-col md:border-r">
        <div className="flex h-14 items-center border-b px-4 font-semibold">
          Portal
        </div>
        {nav}
      </aside>
    </>
  );
}
