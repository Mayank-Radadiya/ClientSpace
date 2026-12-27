"use client";
// src/features/projects/components/ProjectCommandPalette.tsx
// ⌘K command palette using cmdk for milestone quick-add and navigation.
// Fix 5 variant: absolute positioned inside relative wrapper (no portal needed).

import { useState, useEffect, useCallback } from "react";
import { Command } from "cmdk";
import { motion, AnimatePresence } from "motion/react";
import {
  Plus,
  Flag,
  LayoutGrid,
  FileText,
  DollarSign,
  Activity,
  Search,
} from "lucide-react";
import { trpc } from "@/trpc/client";

interface ProjectCommandPaletteProps {
  projectId: string;
  onNavigate: (tab: string) => void;
  onMilestoneCreated?: (id: string) => void;
}

export function ProjectCommandPalette({
  projectId,
  onNavigate,
  onMilestoneCreated,
}: ProjectCommandPaletteProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);

  const createMilestone = trpc.milestones.create.useMutation({
    onSuccess: (data) => {
      setOpen(false);
      setQuery("");
      setCreating(false);
      if (data?.id) {
        onMilestoneCreated?.(data.id);
      }
    },
    onError: () => setCreating(false),
  });

  // Toggle on ⌘K / Ctrl+K
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, []);

  const handleCreateMilestone = useCallback(() => {
    if (!query.trim()) return;
    setCreating(true);
    createMilestone.mutate({
      projectId,
      title: query.trim(),
      status: "todo",
      priority: "medium",
      order: 9999, // Will be sorted
    });
  }, [query, projectId, createMilestone]);

  const navItems = [
    { tab: "milestones", label: "Milestones", icon: <Flag size={14} /> },
    { tab: "kanban", label: "Kanban Board", icon: <LayoutGrid size={14} /> },
    { tab: "files", label: "Files", icon: <FileText size={14} /> },
    { tab: "invoices", label: "Invoices", icon: <DollarSign size={14} /> },
    { tab: "activity", label: "Activity", icon: <Activity size={14} /> },
  ];

  return (
    <>
      {/* Trigger button */}
      <button
        type="button"
        id="project-command-palette-trigger"
        onClick={() => setOpen(true)}
        className="border-border bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-xs focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
        aria-label="Open command palette (⌘K)"
        aria-keyshortcuts="Meta+K"
      >
        <Search size={12} />
        <span>Search or create…</span>
        <kbd className="border-border bg-background ml-auto rounded border px-1 font-mono text-xs">
          ⌘K
        </kbd>
      </button>

      {/* Palette portal */}
      <AnimatePresence>
        {open && (
          <>
            {/* Backdrop */}
            <motion.div
              className="fixed inset-0 z-40 bg-(--inv-backdrop) backdrop-blur-sm"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setOpen(false)}
              aria-hidden
            />

            {/* Dialog */}
            <div className="fixed inset-0 z-50 flex items-start justify-center pt-[20vh]">
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: -8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: -8 }}
                transition={{ duration: 0.15, ease: "easeOut" }}
                className="border-border bg-popover w-full max-w-md overflow-hidden rounded-xl border shadow-(--shadow-popover)"
                role="dialog"
                aria-modal
                aria-label="Command palette"
              >
                <Command shouldFilter={false}>
                  <div className="border-border flex items-center gap-2 border-b px-3 py-2">
                    <Search size={14} className="text-muted-foreground" />
                    <Command.Input
                      value={query}
                      onValueChange={setQuery}
                      placeholder="Add milestone or navigate…"
                      className="text-foreground placeholder:text-muted-foreground flex-1 bg-transparent text-sm focus:outline-none"
                      autoFocus
                    />
                    <kbd className="border-border bg-muted text-muted-foreground rounded border px-1.5 font-mono text-xs">
                      ESC
                    </kbd>
                  </div>

                  <Command.List className="max-h-64 overflow-y-auto p-1">
                    <Command.Empty className="text-muted-foreground py-8 text-center text-sm">
                      {query
                        ? "Press Enter to create this milestone"
                        : "Type to search…"}
                    </Command.Empty>

                    {/* Quick create */}
                    {query.trim() && (
                      <Command.Group heading="Create">
                        <Command.Item
                          value={`create-${query}`}
                          onSelect={handleCreateMilestone}
                          className="text-foreground aria-selected:bg-accent aria-selected:text-accent-foreground flex cursor-pointer items-center gap-2.5 rounded-md px-3 py-2 text-sm"
                          disabled={creating}
                        >
                          <Plus size={14} className="text-success" />
                          <span>
                            {creating ? (
                              "Creating…"
                            ) : (
                              <>
                                Add milestone{" "}
                                <strong>&quot;{query}&quot;</strong>
                              </>
                            )}
                          </span>
                        </Command.Item>
                      </Command.Group>
                    )}

                    {/* Navigation */}
                    <Command.Group heading="Navigate">
                      {navItems
                        .filter(
                          (item) =>
                            !query ||
                            item.label
                              .toLowerCase()
                              .includes(query.toLowerCase()),
                        )
                        .map((item) => (
                          <Command.Item
                            key={item.tab}
                            value={`nav-${item.tab}`}
                            onSelect={() => {
                              onNavigate(item.tab);
                              setOpen(false);
                              setQuery("");
                            }}
                            className="text-foreground aria-selected:bg-accent aria-selected:text-accent-foreground flex cursor-pointer items-center gap-2.5 rounded-md px-3 py-2 text-sm"
                          >
                            <span className="text-muted-foreground">
                              {item.icon}
                            </span>
                            {item.label}
                          </Command.Item>
                        ))}
                    </Command.Group>
                  </Command.List>
                </Command>
              </motion.div>
            </div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
