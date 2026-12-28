"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Command } from "cmdk";
import { ArrowRight, Search } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { workspaceNavigation } from "./sidebar/components/Constants";

export function CommandPalette({ role }: { role: string }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const router = useRouter();

  const toggle = useCallback(() => setOpen((o) => !o), []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        toggle();
      }
    };

    const customHandler = () => setOpen(true);

    window.addEventListener("keydown", handler);
    window.addEventListener("open-command-palette", customHandler);
    return () => {
      window.removeEventListener("keydown", handler);
      window.removeEventListener("open-command-palette", customHandler);
    };
  }, [toggle]);

  const navigate = (href: string) => {
    setOpen(false);
    setSearch("");
    router.push(href);
  };

  const workspacePages = workspaceNavigation(role).flatMap(
    (group) => group.items,
  );
  const filtered = search.trim()
    ? workspacePages.filter((p) =>
        p.label.toLowerCase().includes(search.toLowerCase()),
      )
    : workspacePages;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setSearch("");
      }}
    >
      <DialogContent showCloseButton={false} className="overflow-hidden">
        <DialogTitle className="sr-only">Search pages</DialogTitle>
        <Command
          className="bg-popover overflow-hidden"
          label="Search pages"
          shouldFilter={false}
        >
          {/* Search input */}
          <div className="border-border flex items-center gap-2.5 border-b px-3.5 py-2">
            <Search
              size={16}
              aria-hidden="true"
              className="text-muted-foreground shrink-0"
            />
            <Command.Input
              value={search}
              onValueChange={setSearch}
              placeholder="Search pages…"
              className="placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/25 transition-control h-8 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 text-sm outline-none focus-visible:ring-2 pointer-coarse:h-11"
              autoFocus
            />
            <kbd className="border-border bg-muted text-muted-foreground hidden rounded border px-1.5 py-0.5 font-mono text-xs shadow-(--shadow-control) sm:inline-flex">
              ESC
            </kbd>
          </div>

          {/* Results */}
          <Command.List className="obsidian-scroll max-h-[min(360px,55dvh)] overflow-y-auto p-2">
            {!filtered.length && (
              <Command.Empty className="text-muted-foreground py-10 text-center text-sm">
                No results found.
              </Command.Empty>
            )}

            <Command.Group
              heading="Pages"
              className="[&_[cmdk-group-heading]]:text-muted-foreground [&_[cmdk-group-heading]]:mb-1 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium"
            >
              {filtered.map((page) => (
                <Command.Item
                  key={page.href}
                  value={page.label}
                  onSelect={() => navigate(page.href)}
                  className="group data-[selected=true]:bg-accent-blue-soft data-[selected=true]:text-accent-foreground transition-control flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-sm motion-safe:active:scale-[0.99] pointer-coarse:min-h-11"
                >
                  <div className="bg-muted group-data-[selected=true]:bg-accent-blue-soft/60 transition-control flex h-7 w-7 items-center justify-center rounded-md">
                    <page.icon
                      size={14}
                      className="text-muted-foreground group-data-[selected=true]:text-accent-blue transition-control"
                    />
                  </div>
                  <span className="flex-1">{page.label}</span>
                  <ArrowRight
                    size={14}
                    className="text-accent-blue transition-control opacity-0 group-data-[selected=true]:translate-x-0.5 group-data-[selected=true]:opacity-100"
                  />
                </Command.Item>
              ))}
            </Command.Group>
          </Command.List>

          {/* Footer */}
          <div className="border-border flex items-center justify-between border-t px-4 py-2.5">
            <span className="text-muted-foreground text-xs">
              <kbd className="border-border bg-muted rounded border px-1 py-0.5 font-mono text-xs shadow-(--shadow-control)">
                ↑↓
              </kbd>{" "}
              navigate
            </span>
            <span className="text-muted-foreground text-xs">
              <kbd className="border-border bg-muted rounded border px-1 py-0.5 font-mono text-xs shadow-(--shadow-control)">
                ↵
              </kbd>{" "}
              open
            </span>
          </div>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
