// src/components/ui/switch.tsx
// Minimal accessible toggle switch built on a native checkbox.
// Styled to match shadcn/ui's Switch component API.

"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export interface SwitchProps extends Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "type" | "onChange"
> {
  checked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
}

const Switch = React.forwardRef<HTMLInputElement, SwitchProps>(
  (
    {
      className,
      checked,
      onCheckedChange,
      disabled,
      id,
      "aria-label": ariaLabel,
      ...props
    },
    ref,
  ) => {
    return (
      <label
        htmlFor={id}
        className={cn(
          "has-focus-visible:ring-ring has-focus-visible:ring-offset-background transition-control relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent has-focus-visible:ring-2 has-focus-visible:ring-offset-2 pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1.5 pointer-coarse:after:h-11",
          checked ? "bg-primary hover:bg-primary-hover" : "bg-control",
          disabled && "pointer-events-none cursor-not-allowed opacity-50",
          className,
        )}
      >
        <input
          type="checkbox"
          id={id}
          ref={ref}
          checked={checked}
          disabled={disabled}
          aria-label={ariaLabel}
          onChange={(e) => onCheckedChange?.(e.target.checked)}
          className="sr-only"
          {...props}
        />
        <span
          className={cn(
            "bg-primary-foreground ease-spring-snappy pointer-events-none inline-block h-4 w-4 rounded-full shadow-(--shadow-control) transition-transform duration-(--duration-base)",
            checked ? "translate-x-4" : "translate-x-0",
          )}
        />
      </label>
    );
  },
);

Switch.displayName = "Switch";

export { Switch };
