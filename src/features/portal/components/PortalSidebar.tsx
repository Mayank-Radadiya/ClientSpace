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
  CalendarDays,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useState } from "react";
import Image from "next/image";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetClose,
  SheetTrigger,
} from "@/components/ui/sheet";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

const navItems: NavItem[] = [
  { label: "Dashboard", href: "/portal", icon: LayoutDashboard },
  { label: "Onboarding", href: "/portal/onboarding", icon: ListChecks },
  { label: "Projects", href: "/portal/projects", icon: FolderKanban },
  { label: "Timeline", href: "/portal/timeline", icon: CalendarDays },
  { label: "Invoices", href: "/portal/invoices", icon: FileText },
  { label: "Messages", href: "/portal/messages", icon: MessageSquare },
  { label: "Status digests", href: "/portal/digests", icon: FileText },
  { label: "Documents", href: "/portal/documents", icon: FileIcon },
  { label: "Settings", href: "/portal/settings", icon: Settings },
];

interface Brand {
  orgName: string;
  logoMarkUrl: string | null;
}

function NavigationSheet({
  orgName,
  logoMarkUrl,
  children,
  open,
  onOpenChange,
}: Brand & {
  children: React.ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetTrigger
        aria-label="Open menu"
        className="transition-control hover:bg-muted fixed top-2.5 left-2 z-40 flex size-11 items-center justify-center rounded-md motion-safe:active:scale-95 md:hidden"
      >
        <Menu className="size-5" />
      </SheetTrigger>
      <SheetContent
        side="left"
        showCloseButton={false}
        className="portal-drawer obsidian-scroll bg-sidebar max-w-80 overflow-y-auto"
      >
        <div className="flex items-start gap-2 border-b px-2 py-2.5">
          <SheetClose
            aria-label="Close menu"
            aria-expanded={open}
            className="transition-control hover:bg-muted flex size-11 shrink-0 items-center justify-center rounded-md motion-safe:active:scale-95"
          >
            <X size={18} />
          </SheetClose>
          {logoMarkUrl && (
            <Image
              src={logoMarkUrl}
              alt=""
              width={28}
              height={28}
              className="mt-2 shrink-0 object-contain"
            />
          )}
          <SheetTitle className="min-w-0 flex-1 py-2.5 pr-2 text-base leading-snug wrap-anywhere">
            {orgName}
          </SheetTitle>
        </div>
        {children}
      </SheetContent>
    </Sheet>
  );
}

export function PortalSidebar({ orgName, logoMarkUrl }: Brand) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  const nav = (
    <nav aria-label="Portal" className="flex flex-col gap-0.5 px-3 pt-3 pb-4">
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
              "focus-visible:outline-ring transition-control flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium focus-visible:outline-2 pointer-coarse:min-h-11",
              isActive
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
      <NavigationSheet
        orgName={orgName}
        logoMarkUrl={logoMarkUrl}
        open={open}
        onOpenChange={setOpen}
      >
        {nav}
      </NavigationSheet>
      <aside className="bg-sidebar hidden w-60 shrink-0 border-r md:block">
        <div className="obsidian-scroll sticky top-16 max-h-[calc(100dvh-4rem)] overflow-y-auto">
          <div className="text-muted-foreground flex items-center gap-2 px-6 pt-5 text-xs font-medium">
            {logoMarkUrl && (
              <Image
                src={logoMarkUrl}
                alt=""
                priority
                width={24}
                height={24}
                className="object-contain"
              />
            )}
            Client portal
          </div>
          {nav}
        </div>
      </aside>
    </>
  );
}
