"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";
import type { ToastItem } from "../hooks/useToast";

type ToastStackProps = {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
};

const TYPE_STYLES: Record<
  ToastItem["type"],
  { bar: string; icon: React.ReactNode; bg: string }
> = {
  success: {
    bar: "bg-success",
    bg: "border-success/25",
    icon: (
      <svg
        className="text-success h-4 w-4 shrink-0"
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M3 8l3.5 3.5 6.5-7"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  error: {
    bar: "bg-danger",
    bg: "border-danger/25",
    icon: (
      <svg
        className="text-danger h-4 w-4 shrink-0"
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M4 4l8 8M12 4l-8 8"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
  info: {
    bar: "bg-info",
    bg: "border-info/25",
    icon: (
      <svg
        className="text-info h-4 w-4 shrink-0"
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
      >
        <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.5" />
        <path
          d="M8 7v4M8 5.5v.5"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
  warning: {
    bar: "bg-warning",
    bg: "border-warning/25",
    icon: (
      <svg
        className="text-warning h-4 w-4 shrink-0"
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M8 2L1 14h14L8 2z"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path
          d="M8 6v4M8 11.5v.5"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
};

export function ToastStack({ toasts, onDismiss }: ToastStackProps) {
  const reducedMotion = useReducedMotion();

  return (
    <div className="pointer-events-none fixed bottom-6 left-6 z-[9999] flex flex-col gap-2">
      <AnimatePresence mode="popLayout">
        {toasts.map((toast) => {
          const style = TYPE_STYLES[toast.type];
          return (
            <motion.div
              key={toast.id}
              layout={!reducedMotion}
              initial={reducedMotion ? false : { x: -16, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={reducedMotion ? undefined : { x: -16, opacity: 0 }}
              transition={{
                duration: reducedMotion ? 0 : 0.18,
                ease: [0.25, 1, 0.5, 1],
              }}
              className={cn(
                "bg-popover pointer-events-auto relative flex w-[320px] items-start gap-3 overflow-hidden rounded-(--radius-panel) border px-4 py-3 shadow-(--shadow-popover)",
                style.bg,
              )}
            >
              {/* Left accent bar */}
              <div
                className={cn(
                  "absolute top-0 left-0 h-full w-[3px]",
                  style.bar,
                )}
              />

              {/* Icon */}
              <div className="mt-0.5 ml-2">{style.icon}</div>

              {/* Content */}
              <div className="min-w-0 flex-1">
                <p className="text-foreground text-sm leading-snug font-medium">
                  {toast.message}
                </p>
                {toast.undoLabel && toast.onUndo && (
                  <button
                    type="button"
                    className="text-link hover:text-link/80 transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-popover mt-1 cursor-pointer rounded px-1 py-0.5 text-xs font-medium hover:underline focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none pointer-coarse:min-h-11"
                    onClick={() => {
                      toast.onUndo?.();
                      onDismiss(toast.id);
                    }}
                  >
                    {toast.undoLabel}
                  </button>
                )}
              </div>

              {/* Dismiss button */}
              <button
                type="button"
                className="text-muted-foreground hover:bg-muted hover:text-foreground transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-popover -mt-0.5 -mr-1 grid size-7 shrink-0 cursor-pointer place-items-center rounded-md focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none pointer-coarse:size-11"
                onClick={() => onDismiss(toast.id)}
                aria-label="Dismiss"
              >
                <svg
                  className="h-3.5 w-3.5"
                  viewBox="0 0 14 14"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M2 2l10 10M12 2L2 12"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
