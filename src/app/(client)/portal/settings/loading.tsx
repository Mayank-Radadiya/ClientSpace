import { Skeleton } from "@/components/ui/skeleton";

export default function SettingsLoading() {
  return (
    <div role="status" className="max-w-4xl space-y-6">
      <span className="sr-only">Loading settings</span>
      <div className="border-border space-y-2 border-b pb-5">
        <Skeleton className="h-7 w-32" />
        <Skeleton className="h-4 w-64" />
      </div>
      <div className="flex flex-col gap-6 lg:flex-row">
        <div className="flex flex-wrap gap-1.5 lg:w-48 lg:flex-col">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-10 w-28 rounded-lg lg:w-full" />
          ))}
        </div>
        <div className="bg-card border-border flex-1 space-y-5 rounded-xl border p-5 sm:p-6">
          <div className="flex items-center gap-4">
            <Skeleton className="size-14 rounded-full" />
            <div className="space-y-2">
              <Skeleton className="h-4 w-36" />
              <Skeleton className="h-3.5 w-48" />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
          </div>
          <Skeleton className="h-9 w-32" />
        </div>
      </div>
    </div>
  );
}
