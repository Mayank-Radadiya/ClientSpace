"use client";
import { usePathname } from "next/navigation";
import { DesktopSidebar } from "./DesktopSidebar";
import { MobileSidebar } from "./MobileSidebar";

export function SidebarBody({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <>
      <DesktopSidebar>{children}</DesktopSidebar>
      <MobileSidebar key={pathname}>{children}</MobileSidebar>
    </>
  );
}
