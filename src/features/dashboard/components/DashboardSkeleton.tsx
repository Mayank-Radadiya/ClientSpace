import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export const dashboardGrid =
  "grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]";
export const dashboardMetricGrid = "grid grid-cols-2 gap-3 lg:grid-cols-4";

export function DashboardMetricSkeleton() {
  return (
    <div className={dashboardMetricGrid}>
      {Array.from({ length: 4 }, (_, i) => (
        <Card key={i} className="gap-3 p-3 sm:p-4">
          <div className="flex items-start justify-between gap-2">
            <Skeleton className="mt-1 h-4 w-24 max-w-full" />
            <Skeleton className="size-7 shrink-0 sm:size-8" />
          </div>
          <Skeleton className="h-6 w-20" />
          <Skeleton className="h-3 w-24 max-w-full" />
        </Card>
      ))}
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading dashboard" className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-7 w-52" />
          <Skeleton className="h-4 w-56" />
        </div>
        <div className="flex flex-wrap gap-2">
          <Skeleton className="h-9 w-24" />
          <Skeleton className="h-9 w-28" />
          <Skeleton className="h-9 w-28" />
        </div>
      </div>
      <DashboardMetricSkeleton />
      <div className={dashboardGrid}>
        <Card className="gap-4 p-4 sm:p-5">
          <Skeleton className="h-12 w-44" />
          <Skeleton className="h-52" />
        </Card>
        <Card className="gap-4 p-4 sm:p-5">
          <Skeleton className="h-6 w-40" />
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-5" />
          ))}
        </Card>
      </div>
      <div className={dashboardGrid}>
        <Skeleton className="h-56" />
        <div className="grid gap-4">
          <Skeleton className="h-28" />
          <Skeleton className="h-24" />
        </div>
      </div>
    </div>
  );
}
