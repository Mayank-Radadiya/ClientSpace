import { Skeleton } from "@/components/ui/skeleton";

export function FilesSidebarSkeleton() {
  return (
    <div className="bg-sidebar min-w-0 shrink-0 border-b lg:w-56 lg:border-r lg:border-b-0">
      <div className="flex flex-1 flex-col gap-3 p-4 lg:gap-5 lg:overflow-y-auto">
        {/* Upload Button Placeholder */}
        <Skeleton className="h-9 w-28 rounded-lg lg:w-full" />
        <Skeleton className="h-52 w-full sm:h-36 lg:hidden" />

        {/* Type Filters Placeholder */}
        <div className="hidden space-y-1 lg:block">
          <div className="mb-3 px-1">
            <Skeleton className="h-3 w-16 rounded" />
          </div>
          {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
            <div
              key={i}
              className="flex items-center justify-between px-3 py-2"
            >
              <div className="flex items-center gap-3">
                <Skeleton className="h-4 w-4 rounded-sm" />
                <Skeleton className="h-4 w-24 rounded" />
              </div>
              <Skeleton className="h-3 w-4 rounded" />
            </div>
          ))}
        </div>

        {/* Status Filters Placeholder */}
        <div className="hidden space-y-1 lg:block">
          <div className="mb-3 px-1">
            <Skeleton className="h-3 w-28 rounded" />
          </div>
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="flex items-center justify-between px-3 py-2"
            >
              <div className="flex items-center gap-3">
                <Skeleton className="h-4 w-4 rounded-sm" />
                <Skeleton className="h-4 w-28 rounded" />
              </div>
              <Skeleton className="h-3 w-4 rounded" />
            </div>
          ))}
        </div>

        {/* Stats Placeholder */}
        <div className="hidden space-y-3 border-t pt-4 lg:block">
          <Skeleton className="mb-2 h-3 w-12 rounded" />
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Skeleton className="h-4 w-12 rounded" />
              <Skeleton className="h-4 w-4 rounded" />
            </div>
            <div className="flex items-center gap-2">
              <Skeleton className="h-4 w-16 rounded" />
              <Skeleton className="h-4 w-20 rounded" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
