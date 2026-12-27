"use client";

import { PanelLeft, Search } from "lucide-react";
import { usePathname } from "next/navigation";
import {
  useSidebar,
  workspacePages,
} from "@/components/global/sidebar/components";
import { ThemeToggleButton } from "@/components/global/ThemeToggleButton";
import { cn } from "@/lib/utils";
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
    <div
      className={cn(
        "md:ease-out-quart min-w-0 md:transition-[padding-left] md:duration-(--duration-base)",
        open ? "md:pl-60" : "md:pl-16",
      )}
    >
      <header className="bg-background sticky top-0 z-30 flex h-14 items-center gap-1 border-b pr-3 pl-14 shadow-(--shadow-control) md:px-5">
        <Button
          variant="ghost"
          size="icon"
          className="text-muted-foreground hover:text-foreground hidden md:inline-flex pointer-coarse:size-11"
          aria-controls="workspace-navigation"
          aria-expanded={open}
          aria-label={open ? "Collapse sidebar" : "Expand sidebar"}
          onClick={() => setOpen(!open)}
        >
          <PanelLeft aria-hidden="true" />
        </Button>
        <span className="mr-auto truncate text-sm font-medium tracking-tight md:ml-2 md:border-l md:pl-4">
          {current?.label ?? "Workspaces"}
        </span>
        <Button
          variant="ghost"
          className="text-muted-foreground hover:text-foreground sm:bg-card sm:hover:border-accent-blue/45 sm:hover:bg-muted justify-start px-2 sm:w-52 sm:border sm:shadow-(--shadow-control) pointer-coarse:h-11 max-sm:pointer-coarse:w-11"
          aria-label="Search pages"
          aria-keyshortcuts="Meta+k Control+k"
          onClick={() =>
            window.dispatchEvent(new Event("open-command-palette"))
          }
        >
          <Search aria-hidden="true" />
          <span className="hidden sm:inline">Search…</span>
          <kbd className="bg-muted ml-auto hidden rounded border px-1.5 py-0.5 font-mono text-xs shadow-(--shadow-control) sm:inline">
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
