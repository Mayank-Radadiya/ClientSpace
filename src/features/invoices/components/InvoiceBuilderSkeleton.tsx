import { Skeleton } from "@/components/ui/skeleton";

export function InvoiceBuilderSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading invoice form"
      className="mx-auto w-full max-w-7xl space-y-4"
    >
      <div className="space-y-2">
        <Skeleton className="h-5 w-20 motion-reduce:animate-none" />
        <Skeleton className="h-8 w-44 motion-reduce:animate-none" />
      </div>
      <div className="bg-card flex flex-col overflow-hidden rounded-(--radius-panel) border shadow-(--shadow-panel) lg:flex-row">
        <div className="@container min-w-0 flex-1 divide-y px-4 sm:px-6">
          <div className="space-y-4 py-5">
            <Skeleton className="h-6 w-20 motion-reduce:animate-none" />
            <div className="grid gap-4 @min-[390px]:grid-cols-2">
              {[1, 2, 3, 4, 5].map((field) => (
                <div key={field} className="space-y-1.5">
                  <Skeleton className="h-4 w-20 motion-reduce:animate-none" />
                  <Skeleton className="h-9 w-full motion-reduce:animate-none" />
                </div>
              ))}
            </div>
          </div>
          <div className="space-y-3 py-5">
            <Skeleton className="h-6 w-24 motion-reduce:animate-none" />
            <Skeleton className="h-40 w-full motion-reduce:animate-none @min-[640px]:h-16" />
            <Skeleton className="h-9 w-32 motion-reduce:animate-none" />
          </div>
          <div className="space-y-6 py-5">
            <Skeleton className="h-8 w-20 motion-reduce:animate-none" />
            <Skeleton className="ml-auto h-28 w-full max-w-xs motion-reduce:animate-none" />
            <Skeleton className="ml-auto h-9 w-48 motion-reduce:animate-none" />
          </div>
        </div>
        <div className="bg-muted/35 min-w-0 border-t p-4 sm:p-5 lg:w-2/5 lg:border-t-0 lg:border-l">
          <Skeleton className="mb-3 h-5 w-28 motion-reduce:animate-none" />
          <Skeleton className="h-56 w-full motion-reduce:animate-none" />
        </div>
      </div>
    </div>
  );
}
