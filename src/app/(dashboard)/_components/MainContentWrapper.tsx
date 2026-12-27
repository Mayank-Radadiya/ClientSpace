"use client";

import { PanelLeft, Search } from "lucide-react";
import { usePathname } from "next/navigation";
import {
  useSidebar,
  workspacePages,
} from "@/components/global/sidebar/components";
import { ThemeToggleButton } from "@/components/global/ThemeToggleButton";
import { Button } from "@/components/ui/button";

export default function MainContentWrapper({
  children,
  headerActions,
}: {
  children: React.ReactNode;
  headerActions?: React.ReactNode;
}) {
  const { open, setOpen } = useSidebar();
  const path = usePathname();
  const current = workspacePages.find(
    (page) => path === page.href || path.startsWith(page.href + "/"),
  );
  return (
    <div className={open ? "md:pl-60" : "md:pl-16"}>
      <header className="bg-background sticky top-0 z-30 flex h-14 items-center gap-1 border-b pr-3 pl-14 md:px-5">
        <Button
          variant="ghost"
          size="icon"
          className="hidden md:inline-flex"
          aria-controls="workspace-navigation"
          aria-expanded={open}
          aria-label={open ? "Collapse sidebar" : "Expand sidebar"}
          onClick={() => setOpen(!open)}
        >
          <PanelLeft />
        </Button>
        <span className="mr-auto truncate text-sm font-medium md:ml-2 md:border-l md:pl-4">
          {current?.label ?? "Workspaces"}
        </span>
        <Button
          variant="ghost"
          className="text-muted-foreground sm:bg-card justify-start px-2 sm:w-52 sm:border max-sm:pointer-coarse:size-11"
          aria-label="Search pages"
          aria-keyshortcuts="Meta+k Control+k"
          onClick={() =>
            window.dispatchEvent(new Event("open-command-palette"))
          }
        >
          <Search />
          <span className="hidden sm:inline">Search…</span>
          <kbd className="bg-muted ml-auto hidden rounded px-1.5 font-mono text-xs sm:inline">
            ⌘K
          </kbd>
        </Button>
        {headerActions}
        <ThemeToggleButton />
      </header>
      <main className="mx-auto max-w-7xl p-4 lg:p-6">{children}</main>
    </div>
  );
}
