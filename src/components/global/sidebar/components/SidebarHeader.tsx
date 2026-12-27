/**
 * SidebarHeader Component
 * ----------------------
 * Renders the top section of the sidebar containing the application logo
 * and branding text.
 *
 * Responsibilities:
 *  - Display the app logo with interactive animations
 *  - Show or hide branding text based on sidebar state
 *  - React smoothly to sidebar expand/collapse transitions
 *  - Provide a Cmd+K search trigger button when sidebar is expanded
 *
 * This component is memoized to avoid unnecessary re-renders when
 * sidebar state or props do not change.
 */

"use client";

import { memo } from "react";
import { motion, AnimatePresence } from "motion/react";
import Image from "next/image";
import Link from "next/link";
import { Search } from "lucide-react";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useSidebar } from "./SidebarContext";

export const SidebarHeader = memo(function SidebarHeader() {
  /**
   * Sidebar context state
   * ---------------------
   * open    → whether sidebar is expanded
   * animate → whether sidebar animations are enabled
   */
  const { open, animate } = useSidebar();
  const reduced = useReducedMotion();

  /**
   * Determines whether branding text should be visible.
   * - Always visible if animations are disabled
   * - Visible only when sidebar is expanded if animations are enabled
   */
  const showText = !animate || open;

  /**
   * Fires a synthetic Cmd+K keyboard event so the CommandPalette
   * listener picks it up, opening the palette from the sidebar button.
   */
  const openCommandPalette = () => {
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true }),
    );
  };

  return (
    <div className="flex flex-col gap-2">
      <Link
        href="/"
        className="focus-visible:ring-ring focus-visible:ring-offset-sidebar flex items-center gap-3 rounded-lg px-1 py-2 outline-none focus-visible:ring-2 focus-visible:ring-offset-1"
      >
        {/* Logo container */}
        <motion.div
          className="bg-background/50 ring-border hover:ring-primary/60 transition-control flex h-11 w-11 shrink-0 items-center justify-center rounded-xl shadow-(--shadow-control) ring-1"
          whileHover={reduced ? undefined : { scale: 1.04 }}
          whileTap={reduced ? undefined : { scale: 0.96 }}
          transition={{ duration: reduced ? 0 : 0.14, ease: [0.25, 1, 0.5, 1] }}
        >
          <Image
            src="/logo.svg"
            alt="Logo"
            width={36}
            height={36}
            style={{ width: "auto", height: "auto" }}
            priority
          />
        </motion.div>

        {/* Branding text (conditionally rendered) */}
        <AnimatePresence initial={false}>
          {showText && (
            <motion.div
              initial={reduced ? false : { opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              exit={reduced ? undefined : { opacity: 0, x: -6 }}
              transition={{
                duration: reduced ? 0 : 0.18,
                ease: [0.25, 1, 0.5, 1],
              }}
              className="absolute top-8 left-22 flex flex-col leading-tight"
            >
              <span className="text-xl font-bold tracking-tight">
                Client
                <span className="text-primary ml-0.5 font-mono text-2xl font-bold">
                  Space
                </span>
              </span>
              <span className="text-muted-foreground text-xs">
                The Client Portal for Freelancers
              </span>
            </motion.div>
          )}
        </AnimatePresence>
      </Link>

      {/* Cmd+K search trigger — only visible when sidebar is expanded */}
      <AnimatePresence initial={false}>
        {showText && (
          <motion.button
            type="button"
            initial={reduced ? false : { opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? undefined : { opacity: 0, y: -4 }}
            transition={{
              duration: reduced ? 0 : 0.16,
              ease: [0.25, 1, 0.5, 1],
            }}
            onClick={openCommandPalette}
            className="border-border bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring focus-visible:ring-offset-sidebar transition-control flex w-full cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-offset-1 motion-safe:active:scale-[0.99] pointer-coarse:min-h-11"
            aria-label="Open command palette"
          >
            <Search size={12} className="shrink-0" />
            <span className="flex-1 text-left">Search…</span>
            <kbd className="border-border bg-background rounded border px-1 py-0.5 font-mono text-xs shadow-(--shadow-control)">
              ⌘K
            </kbd>
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
});
