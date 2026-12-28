"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  User,
  Building,
  Paintbrush,
  Globe,
  CreditCard,
  Bell,
  Palette,
  Webhook,
} from "lucide-react";
import { canManageWorkspace } from "@/lib/auth/workspace-capabilities";
import { cn } from "@/lib/utils";

const SETTINGS_NAV = [
  { label: "Profile", href: "/settings/profile", icon: User },
  { label: "Business", href: "/settings/business", icon: Building },
  {
    label: "Branding",
    href: "/settings/branding",
    icon: Paintbrush,
    requiresManagement: true,
  },
  {
    label: "Domain",
    href: "/settings/domain",
    icon: Globe,
    requiresManagement: true,
  },
  {
    label: "Billing",
    href: "/settings/billing",
    icon: CreditCard,
    requiresManagement: true,
  },
  { label: "Notifications", href: "/settings/notifications", icon: Bell },
  { label: "Appearance", href: "/settings/appearance", icon: Palette },
  {
    label: "Webhooks",
    href: "/settings/webhooks",
    icon: Webhook,
    requiresManagement: true,
  },
];

export function SettingsNavigation({
  children,
  showWebhooks,
  role,
}: {
  children: React.ReactNode;
  showWebhooks: boolean;
  role: string | undefined;
}) {
  const pathname = usePathname();
  const canManage = canManageWorkspace(role);
  const nav = SETTINGS_NAV.filter(
    ({ href, requiresManagement }) =>
      (!requiresManagement || canManage) &&
      (href !== "/settings/webhooks" || showWebhooks),
  );

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6 lg:flex-row lg:gap-8 lg:px-8 lg:py-8">
      {/* Mobile and tablet navigation: horizontal scrolling tab bar */}
      <nav
        aria-label="Settings navigation"
        className="hide-scrollbar border-border -mx-4 flex shrink-0 gap-1.5 overflow-x-auto border-b px-4 pb-3 sm:-mx-6 sm:px-6 lg:hidden"
      >
        {nav.map(({ label, href, icon: Icon }) => {
          const isActive = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              key={href}
              href={href}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "transition-control inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium whitespace-nowrap pointer-coarse:min-h-11",
                isActive
                  ? "border-accent-blue/35 bg-accent-blue-soft text-accent-blue shadow-(--shadow-control)"
                  : "border-border bg-card text-muted-foreground hover:border-border-strong hover:bg-muted hover:text-foreground",
              )}
            >
              <Icon className="size-3.5 shrink-0" aria-hidden="true" />
              {label}
            </Link>
          );
        })}
      </nav>

      {/* Desktop side navigation */}
      <nav
        aria-label="Settings navigation"
        className="hidden w-52 shrink-0 flex-col gap-1 lg:flex"
      >
        <p className="text-muted-foreground mb-2 px-3 text-xs font-medium">
          Settings
        </p>
        <div className="space-y-0.5">
          {nav.map(({ label, href, icon: Icon }) => {
            const isActive =
              pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "transition-control relative flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium",
                  isActive
                    ? "bg-accent-blue-soft text-accent-blue before:bg-accent-blue shadow-(--shadow-control) before:absolute before:inset-y-1.5 before:left-0 before:w-0.5 before:rounded-full"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Icon
                  className={cn(
                    "size-4 shrink-0",
                    isActive ? "text-accent-blue" : "text-muted-foreground",
                  )}
                  aria-hidden="true"
                />
                {label}
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Content pane */}
      <div
        className={cn(
          "bg-card border-border min-w-0 flex-1 rounded-xl border p-5 shadow-(--shadow-panel) sm:p-6 lg:p-8",
          pathname === "/settings/webhooks" && "max-sm:p-4",
        )}
      >
        {children}
      </div>
    </div>
  );
}
