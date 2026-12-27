import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function InvoiceTableSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading invoices" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-7 w-28" />
          <Skeleton className="h-4 w-36" />
        </div>
        <div className="flex flex-wrap gap-2">
          <Skeleton className="h-9 w-24" />
          <Skeleton className="h-9 w-28" />
        </div>
      </div>
      <Skeleton className="h-8 w-72 max-w-full" />
      <div className="flex flex-wrap gap-2">
        <Skeleton className="h-9 w-full sm:w-64" />
        <Skeleton className="h-9 w-24" />
        <Skeleton className="h-9 w-28" />
      </div>
      <div className="grid gap-3 md:gap-0 md:overflow-hidden md:rounded-xl md:border">
        {Array.from({ length: 4 }, (_, i) => (
          <Card
            key={i}
            className="flex-row items-start justify-between gap-4 p-4 md:rounded-none md:border-x-0 md:border-t-0"
          >
            <div className="space-y-2">
              <Skeleton className="h-4 w-16" />
              <Skeleton className="h-3 w-28" />
            </div>
            <Skeleton className="h-5 w-16 rounded-full" />
          </Card>
        ))}
      </div>
    </div>
  );
}
