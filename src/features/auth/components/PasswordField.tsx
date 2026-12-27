"use client";

import { useState, forwardRef } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface PasswordFieldProps extends React.ComponentProps<typeof Input> {
  leftIcon?: React.ReactNode;
}

export const PasswordField = forwardRef<HTMLInputElement, PasswordFieldProps>(
  ({ leftIcon, ...props }, ref) => {
    const [show, setShow] = useState(false);

    return (
      <div className="relative flex w-full items-center justify-between">
        {leftIcon && (
          <div className="text-muted-foreground pointer-events-none absolute inset-y-0 left-0 z-10 flex items-center pl-3">
            {leftIcon}
          </div>
        )}
        <Input
          {...props}
          ref={ref}
          className={cn(
            "has-focus-visible:outline-ring h-11 has-focus-visible:ring-0 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 [&>input]:h-full [&>input]:pr-12",
            leftIcon && "[&>input]:pl-10",
            props.className,
          )}
          type={show ? "text" : "password"}
          placeholder={props.placeholder || "Enter your password"}
        />

        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={show ? "Hide password" : "Show password"}
          title={show ? "Hide password" : "Show password"}
          className="text-muted-foreground hover:bg-accent-blue-soft hover:text-accent-blue absolute inset-y-0 right-0 size-11"
          onClick={() => setShow((v) => !v)}
        >
          <span
            className="transition-control flex items-center justify-center motion-safe:data-[show=true]:rotate-12"
            data-show={show}
          >
            {show ? (
              <EyeOff className="h-4.5 w-4.5" />
            ) : (
              <Eye className="h-4.5 w-4.5" />
            )}
          </span>
        </Button>
      </div>
    );
  },
);

PasswordField.displayName = "PasswordField";
