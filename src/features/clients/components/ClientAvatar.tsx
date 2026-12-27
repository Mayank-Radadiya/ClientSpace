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
  sm: "h-8 w-8 text-[11px]",
  md: "h-10 w-10 text-[14px]",
  lg: "h-12 w-12 text-[16px]",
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
    return (
      <div
        className={cn(
          "relative shrink-0 overflow-hidden rounded-lg",
          sizeClass,
          onClick && "cursor-pointer",
        )}
        onClick={onClick}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={avatarUrl}
          alt={displayName}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={cn(
        "border-border relative flex shrink-0 items-center justify-center rounded-lg border bg-(--accent-blue-soft) font-semibold text-(--accent-blue) select-none",
        sizeClass,
        onClick && "cursor-pointer transition-opacity hover:opacity-90",
      )}
      onClick={onClick}
      title={displayName}
    >
      {initial}
    </div>
  );
}
