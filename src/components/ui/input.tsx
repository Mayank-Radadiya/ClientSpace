"use client";

import { Input as InputPrimitive } from "@base-ui/react/input";
import type * as React from "react";

import { cn } from "@/lib/utils";

type InputProps = Omit<
  InputPrimitive.Props & React.RefAttributes<HTMLInputElement>,
  "size"
> & {
  size?: "sm" | "default" | "lg" | number;
  unstyled?: boolean;
  nativeInput?: boolean;
};

function Input({
  className,
  size = "default",
  unstyled = false,
  nativeInput = false,
  style,
  ...props
}: InputProps) {
  const inputClassName = cn(
    "rounded-inherit h-8.5 w-full min-w-0 px-[calc(--spacing(3)-1px)] leading-8.5 outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed sm:h-7.5 sm:leading-7.5",
    size === "sm" &&
      "h-7.5 px-[calc(--spacing(2.5)-1px)] leading-7.5 sm:h-6.5 sm:leading-6.5",
    size === "lg" && "h-9.5 leading-9.5 sm:h-8.5 sm:leading-8.5",
    props.type === "search" &&
      "[&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none [&::-webkit-search-results-button]:appearance-none [&::-webkit-search-results-decoration]:appearance-none",
    props.type === "file" &&
      "text-muted-foreground file:me-3 file:bg-transparent file:font-medium file:text-foreground file:text-sm",
  );

  return (
    <span
      className={
        cn(
          !unstyled &&
            "border-control bg-background text-foreground ring-ring/25 has-focus-visible:border-ring has-aria-invalid:border-destructive has-aria-invalid:ring-destructive/25 has-aria-invalid:has-focus-visible:border-destructive transition-control not-has-disabled:not-has-aria-invalid:not-has-focus-visible:hover:border-accent-blue has-autofill:bg-foreground/4 dark:has-autofill:bg-foreground/8 relative inline-flex w-full items-center rounded-md border text-base shadow-(--shadow-control) has-focus-visible:ring-2 has-disabled:cursor-not-allowed has-disabled:opacity-50 sm:text-sm",
          className,
        ) || undefined
      }
      data-size={size}
      data-slot="input-control"
    >
      {nativeInput ? (
        <input
          className={inputClassName}
          data-slot="input"
          size={typeof size === "number" ? size : undefined}
          style={typeof style === "function" ? undefined : style}
          {...props}
        />
      ) : (
        <InputPrimitive
          className={inputClassName}
          data-slot="input"
          size={typeof size === "number" ? size : undefined}
          style={style}
          {...props}
        />
      )}
    </span>
  );
}

export { Input, type InputProps, InputPrimitive };
