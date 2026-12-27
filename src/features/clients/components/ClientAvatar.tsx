"use client";

import { cn } from "@/lib/utils";

type ClientAvatarProps = {
  companyName?: string | null;
  contactName?: string | null;
  email?: string | null;
  avatarUrl?: string | null;
  size?: "sm" | "md" | "lg";
  onClick?: () => void;
};

const SIZE_CLASSES = {
  sm: "h-8 w-8 text-xs",
  md: "h-10 w-10 text-sm",
  lg: "h-12 w-12 text-base",
};

export function ClientAvatar({
  companyName,
  contactName,
  email,
  avatarUrl,
  size = "md",
  onClick,
}: ClientAvatarProps) {
  const displayName = companyName ?? contactName ?? email ?? "?";
  const initial = displayName.charAt(0).toUpperCase();

  const sizeClass = SIZE_CLASSES[size];

  if (avatarUrl) {
    const img = (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        src={avatarUrl}
        alt={displayName}
        className="h-full w-full object-cover"
      />
    );

    if (onClick) {
      return (
        <button
          type="button"
          className={cn(
            "transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background relative shrink-0 cursor-pointer overflow-hidden rounded-lg hover:opacity-90 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none motion-safe:active:scale-[0.97]",
            sizeClass,
          )}
          onClick={onClick}
          aria-label={displayName}
          title={displayName}
        >
          {img}
        </button>
      );
    }

    return (
      <div
        className={cn(
          "relative shrink-0 overflow-hidden rounded-lg",
          sizeClass,
        )}
        title={displayName}
      >
        {img}
      </div>
    );
  }

  const fallbackBase =
    "border-border relative flex shrink-0 items-center justify-center rounded-lg border bg-(--accent-blue-soft) font-semibold text-(--accent-blue) select-none";

  if (onClick) {
    return (
      <button
        type="button"
        className={cn(
          fallbackBase,
          "transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background cursor-pointer hover:opacity-90 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none motion-safe:active:scale-[0.97]",
          sizeClass,
        )}
        onClick={onClick}
        aria-label={displayName}
        title={displayName}
      >
        {initial}
      </button>
    );
  }

  return (
    <div className={cn(fallbackBase, sizeClass)} title={displayName}>
      {initial}
    </div>
  );
}
