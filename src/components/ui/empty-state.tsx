import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function EmptyState({
  title,
  description,
  action,
  className,
}: {
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "bg-card text-card-foreground rounded-xl border px-4 py-8 text-center wrap-anywhere",
        className,
      )}
    >
      <h2 className="text-foreground text-base font-semibold">{title}</h2>
      <p className="text-muted-foreground mx-auto mt-1 max-w-sm text-sm">
        {description}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
