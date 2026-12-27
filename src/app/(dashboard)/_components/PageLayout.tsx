"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface PageLayoutProps {
  children: ReactNode;
  title?: string;
  subtitle?: string;
  actions?: ReactNode;

  bleed?: boolean;
  className?: string;
}

export function PageLayout({
  children,
  title,
  subtitle,
  actions,
  bleed = false,
  className,
}: PageLayoutProps) {
  const Wrapper = bleed ? FullBleedWrapper : StandardWrapper;

  return (
    <Wrapper className={className}>
      {(title || actions) && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <div className="min-w-0">
            {title && (
              <h1 className="text-foreground text-2xl font-semibold tracking-tight">
                {title}
              </h1>
            )}
            {subtitle && (
              <p className="text-muted-foreground mt-1 text-sm leading-relaxed">
                {subtitle}
              </p>
            )}
          </div>
          {actions && (
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {actions}
            </div>
          )}
        </div>
      )}
      {children}
    </Wrapper>
  );
}

function StandardWrapper({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={cn("space-y-6", className)}>{children}</div>;
}

function FullBleedWrapper({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn("-m-4 min-h-screen lg:-m-6", className)}
      style={{ padding: "clamp(16px, 3vw, 24px)" }}
    >
      <div className="relative z-10 mx-auto max-w-[1400px] space-y-6">
        {children}
      </div>
    </div>
  );
}
