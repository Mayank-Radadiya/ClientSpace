"use client";

import { Field as FieldPrimitive } from "@base-ui/react/field";
import { mergeProps } from "@base-ui/react/merge-props";
import type * as React from "react";

import { cn } from "@/lib/utils";

type TextareaProps = React.ComponentProps<"textarea"> & {
  size?: "sm" | "default" | "lg" | number;
  unstyled?: boolean;
};

function Textarea({
  className,
  size = "default",
  unstyled = false,
  ...props
}: TextareaProps) {
  return (
    <span
      className={
        cn(
          !unstyled &&
            "border-control bg-background text-foreground has-focus-visible:ring-ring/25 has-focus-visible:border-ring has-aria-invalid:border-destructive has-aria-invalid:ring-destructive/25 has-aria-invalid:has-focus-visible:border-destructive transition-control not-has-disabled:not-has-aria-invalid:not-has-focus-visible:hover:border-accent-blue relative inline-flex w-full rounded-md border text-base shadow-(--shadow-control) has-focus-visible:ring-2 has-disabled:cursor-not-allowed has-disabled:opacity-50 sm:text-sm",
          className,
        ) || undefined
      }
      data-size={size}
      data-slot="textarea-control"
    >
      <FieldPrimitive.Control
        render={(defaultProps) => (
          <textarea
            className={cn(
              "placeholder:text-muted-foreground rounded-inherit field-sizing-content min-h-17.5 w-full px-[calc(--spacing(3)-1px)] py-[calc(--spacing(1.5)-1px)] outline-none disabled:cursor-not-allowed max-sm:min-h-20.5",
              size === "sm" &&
                "min-h-16.5 px-[calc(--spacing(2.5)-1px)] py-[calc(--spacing(1)-1px)] max-sm:min-h-19.5",
              size === "lg" &&
                "min-h-18.5 py-[calc(--spacing(2)-1px)] max-sm:min-h-21.5",
            )}
            data-slot="textarea"
            {...mergeProps(defaultProps, props)}
          />
        )}
      />
    </span>
  );
}

export { Textarea, type TextareaProps, FieldPrimitive };
