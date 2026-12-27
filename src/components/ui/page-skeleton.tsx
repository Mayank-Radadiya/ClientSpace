import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export function PageSkeleton({
  layout = "list",
  label = "Loading page",
  className,
}: {
  layout?: "list" | "detail";
  label?: string;
  className?: string;
}) {
  return (
    <div role="status" className={cn("min-w-0 space-y-4", className)}>
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <Skeleton className="h-7 w-36" />
          <Skeleton className="h-9 w-24" />
        </div>
        {layout === "list" ? (
          <div className="bg-card divide-y rounded-xl border">
            {[0, 1, 2, 3].map((row) => (
              <div
                key={row}
                className="flex items-center justify-between gap-4 p-4"
              >
                <Skeleton className="h-4 w-2/5" />
                <Skeleton className="h-5 w-16" />
              </div>
            ))}
          </div>
        ) : (
          <div className="bg-card space-y-4 rounded-xl border p-4">
            <Skeleton className="h-5 w-1/3" />
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-24 w-full rounded-xl" />
          </div>
        )}
      </div>
    </div>
  );
}
