// @vitest-environment jsdom

import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import Sidebar from "@/app/_components/Sidebar";
import { CommandPalette } from "@/components/global/CommandPalette";
import { SidebarProvider } from "@/components/global/sidebar/components";
import { SettingsNavigation } from "@/features/settings/components/SettingsNavigation";

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/app/_components/SidebarLink", () => ({
  SidebarLink: ({ href, label }: { href: string; label: string }) => (
    <a href={href}>{label}</a>
  ),
}));
vi.mock("@/app/_components/SidebarUserContainer", () => ({
  SidebarUserContainer: () => null,
}));
vi.mock("@/components/global/org-switcher/OrgDropdown", () => ({
  OrgDropdown: () => null,
}));
vi.mock("@/components/global/sidebar/components/MobileSidebar", () => ({
  MobileSidebar: ({ children }: { children: ReactNode }) => (
    <aside id="mobile-drawer">{children}</aside>
  ),
}));
vi.mock("@/components/ui/dialog", () => ({
  Dialog: ({ open, children }: { open: boolean; children: ReactNode }) =>
    open && <div id="palette">{children}</div>,
  DialogContent: ({ children }: { children: ReactNode }) => children,
  DialogTitle: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("cmdk", () => {
  const Wrapper = ({ children }: { children?: ReactNode }) => (
    <div>{children}</div>
  );
  return {
    Command: Object.assign(Wrapper, {
      Input: Wrapper,
      List: Wrapper,
      Empty: Wrapper,
      Group: Wrapper,
      Item: Wrapper,
    }),
  };
});

it.each(["owner", "admin", "member"])(
  "applies the same role rules to sidebar, mobile drawer, commands and settings for %s",
  async (role) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const host = document.createElement("div");
    const root = createRoot(host);
    const canManage = role !== "member";

    try {
      await act(() =>
        root.render(
          <SidebarProvider>
            <Sidebar
              logoutAction={vi.fn()}
              organizations={[]}
              currentOrgId="current"
              currentOrgName="Current"
              currentRole={role}
            />
            <CommandPalette role={role} />
            <SettingsNavigation role={role} showWebhooks={true}>
              Settings
            </SettingsNavigation>
          </SidebarProvider>,
        ),
      );
      for (const surface of ["#workspace-navigation", "#mobile-drawer"]) {
        expect(
          host.querySelector(`${surface} a[href="/dashboard"]`),
        ).not.toBeNull();
        expect(!!host.querySelector(`${surface} a[href="/reports"]`)).toBe(
          canManage,
        );
      }

      await act(() => {
        window.dispatchEvent(
          new KeyboardEvent("keydown", { ctrlKey: true, key: "k" }),
        );
      });
      expect(host.querySelector("#palette")?.textContent).toContain(
        "Dashboard",
      );
      expect(
        host.querySelector("#palette")!.textContent!.includes("Reports"),
      ).toBe(canManage);

      const settings = host.querySelectorAll(
        'nav[aria-label="Settings navigation"]',
      );
      expect(settings).toHaveLength(2);
      for (const surface of settings) {
        expect(
          surface.querySelector('[href="/settings/profile"]'),
        ).not.toBeNull();
        for (const path of ["branding", "billing", "domain", "webhooks"]) {
          expect(!!surface.querySelector(`[href="/settings/${path}"]`)).toBe(
            canManage,
          );
        }
      }
    } finally {
      await act(() => root.unmount());
      vi.unstubAllGlobals();
    }
  },
);
