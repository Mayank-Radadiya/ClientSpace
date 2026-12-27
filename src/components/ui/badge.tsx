"use client";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "relative inline-flex shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full border border-current/10 font-medium outline-none transition-control focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 [&_svg:not([class*='opacity-'])]:opacity-80 [&_svg:not([class*='size-'])]:size-3.5 sm:[&_svg:not([class*='size-'])]:size-3 [&_svg]:pointer-events-none [&_svg]:shrink-0 [button&,a&]:cursor-pointer [button&,a&]:motion-safe:active:scale-[0.98] [button&,a&]:pointer-coarse:after:absolute [button&,a&]:pointer-coarse:after:inset-0 [button&,a&]:pointer-coarse:after:m-auto [button&,a&]:pointer-coarse:after:size-full [button&,a&]:pointer-coarse:after:min-h-11 [button&,a&]:pointer-coarse:after:min-w-11",
  {
    defaultVariants: {
      size: "default",
      variant: "default",
    },
    variants: {
      dot: {
        true: "gap-1.5 ps-2 before:size-1.5 before:shrink-0 before:rounded-full before:bg-current",
      },
      size: {
        default: "min-h-5 min-w-5 px-2 text-xs leading-4",
        lg: "h-6.5 min-w-6.5 px-[calc(--spacing(1.5)-1px)] text-base sm:h-5.5 sm:min-w-5.5 sm:text-sm",
        sm: "min-h-4 min-w-4 px-1.5 text-xs leading-4",
      },
      variant: {
        default: "bg-muted text-foreground",
        destructive:
          "bg-destructive text-destructive-foreground [button&,a&]:hover:opacity-90",
        error: "bg-danger-soft text-danger",
        info: "bg-muted text-info",
        outline:
          "border-input bg-background text-foreground dark:bg-input/32 [button&,a&]:hover:bg-accent/50 dark:[button&,a&]:hover:bg-input/48",
        secondary:
          "bg-secondary text-secondary-foreground [button&,a&]:hover:bg-secondary/90",
        success: "bg-success-soft text-success",
        warning: "bg-warning-soft text-warning",
      },
    },
  },
);

interface BadgeProps extends useRender.ComponentProps<"span"> {
  dot?: boolean;
  variant?: VariantProps<typeof badgeVariants>["variant"];
  size?: VariantProps<typeof badgeVariants>["size"];
}

function Badge({
  className,
  variant,
  size,
  dot,
  render,
  ...props
}: BadgeProps) {
  const showDot =
    dot ?? ["success", "warning", "error", "info"].includes(variant ?? "");
  const defaultProps = {
    className: cn(badgeVariants({ className, size, variant, dot: showDot })),
    "data-slot": "badge",
  };

  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(defaultProps, props),
    render,
  });
}

export { Badge, badgeVariants };
