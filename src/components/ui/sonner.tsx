"use client";

import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import { useTheme } from "next-themes";
import type { CSSProperties } from "react";
import { Toaster as Sonner, type ToasterProps } from "sonner";
import { cn } from "@/lib/utils";

const themeStyle = {
  "--border-radius": "var(--radius-panel)",
  "--normal-bg": "var(--card)",
  "--normal-bg-hover": "var(--accent)",
  "--normal-border": "var(--border)",
  "--normal-border-hover": "var(--border)",
  "--normal-text": "var(--foreground)",
  "--gray1": "var(--card)",
  "--gray2": "var(--accent)",
  "--gray4": "var(--border)",
  "--gray5": "var(--border)",
  "--gray11": "var(--muted-foreground)",
  "--gray12": "var(--foreground)",
} as CSSProperties;

const focusStyle =
  "focus-visible:outline-2! focus-visible:outline-offset-2! focus-visible:outline-ring!";

export function Toaster({
  className,
  style,
  toastOptions,
  ...props
}: ToasterProps) {
  const { resolvedTheme } = useTheme();
  const theme =
    resolvedTheme === "light" || resolvedTheme === "dark"
      ? resolvedTheme
      : "system";

  return (
    <Sonner
      theme={theme}
      closeButton
      pauseWhenPageIsHidden
      icons={{
        success: (
          <CircleCheck aria-hidden="true" className="text-success size-4" />
        ),
        info: <Info aria-hidden="true" className="text-info size-4" />,
        warning: (
          <TriangleAlert aria-hidden="true" className="text-warning size-4" />
        ),
        error: (
          <CircleAlert aria-hidden="true" className="text-danger size-4" />
        ),
      }}
      className={cn("font-sans! motion-reduce:transition-none!", className)}
      style={{ ...themeStyle, ...style }}
      toastOptions={{
        ...toastOptions,
        classNames: {
          ...toastOptions?.classNames,
          toast: cn(
            "shadow-(--shadow-popover)!",
            focusStyle,
            toastOptions?.classNames?.toast,
          ),
          closeButton: cn(
            "size-6! rounded-md! transition-control! pointer-coarse:size-11!",
            focusStyle,
            toastOptions?.classNames?.closeButton,
          ),
          actionButton: cn(
            "transition-control!",
            focusStyle,
            toastOptions?.classNames?.actionButton,
          ),
        },
        actionButtonStyle: {
          background: "var(--primary)",
          color: "var(--primary-foreground)",
          borderRadius: "var(--radius)",
          ...toastOptions?.actionButtonStyle,
        },
      }}
      {...props}
    />
  );
}
