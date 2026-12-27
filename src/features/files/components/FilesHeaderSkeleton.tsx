import { Skeleton } from "@/components/ui/skeleton";

export function FilesHeaderSkeleton() {
  return (
    <div className="border-border bg-background flex shrink-0 flex-col gap-3 border-b px-4 py-3 sm:px-6">
      <div className="flex items-center gap-1.5 text-xs">
        <Skeleton className="h-3 w-14 rounded" />
        <span className="text-muted-foreground/30">/</span>
        <Skeleton className="h-3 w-10 rounded" />
        <span className="text-muted-foreground/30">/</span>
        <Skeleton className="text-primary h-3 w-8 rounded" />
      </div>
      <div className="flex flex-col gap-1.5">
        <Skeleton className="h-8 w-24 rounded-lg" />
        <div className="flex items-center gap-1.5">
          <Skeleton className="h-3.5 w-3.5 rounded-sm opacity-70" />
          <Skeleton className="h-3 w-16 rounded" />
        </div>
      </div>
    </div>
  );
}
